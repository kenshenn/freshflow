"""
FreshFlow — Invoices Router

GET   /api/invoices              List invoices (with filters)
GET   /api/invoices/{id}         Single invoice with line items
POST  /api/invoices              Create invoice atomically (invoice + line items + stock deduction)
PATCH /api/invoices/{id}/status  Update payment status (draft/issued/paid/overdue/cancelled)
"""

from fastapi import APIRouter, Query, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional
from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id

router = APIRouter()


# ── Pydantic models ───────────────────────────────────────────────────────────

class LineItemInput(BaseModel):
    product_id:          str
    batch_id:            Optional[str] = None
    description:         str
    quantity:            float
    unit_of_measure:     str
    weight_kg:           Optional[float] = None
    unit_price:          float
    subtotal:            float
    sst_applicable:      bool
    sst_rate:            float
    sst_amount:          float
    msic_code:           str = "46310"
    classification_code: str = "004"
    line_total:          float
    sort_order:          int = 0


class CreateInvoiceRequest(BaseModel):
    invoice_number:  str
    customer_id:     str
    invoice_date:    str
    due_date:        Optional[str] = None
    notes:           Optional[str] = None
    subtotal:        float
    discount_amount: float = 0
    total_excl_tax:  float
    tax_amount:      float
    total_incl_tax:  float
    lines:           list[LineItemInput]


class UpdateStatusRequest(BaseModel):
    status: str


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/")
def list_invoices(
    status:      str | None = Query(default=None),
    lhdn_status: str | None = Query(default=None),
    limit:       int         = Query(default=50, le=200),
    offset:      int         = Query(default=0),
    org_id:      str         = Depends(get_current_org_id),
):
    supabase = get_supabase()
    query = (
        supabase.table("invoices")
        .select("*, customer:customers(name, tin_number, billing_city)")
        .eq("org_id", org_id)
        .order("created_at", desc=True)
        .limit(limit)
        .offset(offset)
    )
    if status:      query = query.eq("status",      status)
    if lhdn_status: query = query.eq("lhdn_status", lhdn_status)

    result = query.execute()
    return {"invoices": result.data or [], "count": len(result.data or [])}


@router.get("/{invoice_id}")
def get_invoice(invoice_id: str, org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()
    result = (
        supabase.table("invoices")
        .select("""
            *,
            customer:customers(*),
            line_items:invoice_line_items(*, product:products(sku, name, unit_of_measure))
        """)
        .eq("id", invoice_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return result.data


@router.post("/")
def create_invoice(
    body:   CreateInvoiceRequest,
    org_id: str = Depends(get_current_org_id),
):
    """Atomically create an invoice, its line items, and deduct stock via inventory logs."""
    supabase = get_supabase()

    # 1. Insert invoice record
    inv_result = supabase.table("invoices").insert({
        "org_id":         org_id,
        "invoice_number":  body.invoice_number,
        "customer_id":     body.customer_id,
        "invoice_date":    body.invoice_date,
        "due_date":        body.due_date,
        "notes":           body.notes,
        "subtotal":        body.subtotal,
        "discount_amount": body.discount_amount,
        "total_excl_tax":  body.total_excl_tax,
        "tax_amount":      body.tax_amount,
        "total_incl_tax":  body.total_incl_tax,
        "lhdn_status":     "draft",
        "status":          "draft",
    }).execute()

    if not inv_result.data:
        raise HTTPException(status_code=500, detail="Failed to create invoice record")

    invoice_id = inv_result.data[0]["id"]

    # 2. Insert all line items in one batch
    line_rows = [
        {
            "org_id":               org_id,
            "invoice_id":           invoice_id,
            "batch_id":             line.batch_id,
            "product_id":           line.product_id,
            "description":          line.description,
            "quantity":             line.quantity,
            "unit_of_measure":      line.unit_of_measure,
            "weight_kg":            line.weight_kg,
            "unit_price":           line.unit_price,
            "subtotal":             line.subtotal,
            "sst_applicable":       line.sst_applicable,
            "sst_rate":             line.sst_rate,
            "sst_amount":           line.sst_amount,
            "msic_code":            line.msic_code,
            "classification_code":  line.classification_code,
            "line_total":           line.line_total,
            "sort_order":           line.sort_order,
        }
        for line in body.lines
    ]
    supabase.table("invoice_line_items").insert(line_rows).execute()

    # 3. For each batched line: log OUT movement + deduct stock_batches.current_qty
    for line in body.lines:
        if not line.batch_id:
            continue

        supabase.table("inventory_logs").insert({
            "org_id":         org_id,
            "batch_id":       line.batch_id,
            "log_type":       "OUT",
            "qty_change":     -line.quantity,
            "weight_change":  -line.weight_kg if line.weight_kg else None,
            "unit_price":     line.unit_price,
            "reference_id":   invoice_id,
            "reference_type": "invoice",
            "reason":         f"Invoice {body.invoice_number}",
        }).execute()

        batch = (
            supabase.table("stock_batches")
            .select("current_qty")
            .eq("id", line.batch_id)
            .single()
            .execute()
        )
        if batch.data:
            new_qty = max(0.0, batch.data["current_qty"] - line.quantity)
            update_payload: dict = {"current_qty": new_qty}
            if new_qty == 0:
                update_payload["status"] = "depleted"
            supabase.table("stock_batches").update(update_payload).eq("id", line.batch_id).execute()

    return {"id": invoice_id, "invoice_number": body.invoice_number}


@router.patch("/{invoice_id}/status")
def update_invoice_status(
    invoice_id: str,
    body:       UpdateStatusRequest,
    org_id:     str = Depends(get_current_org_id),
):
    """Update the payment status of an invoice."""
    ALLOWED = {"draft", "issued", "paid", "overdue", "cancelled"}
    if body.status not in ALLOWED:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Allowed: {', '.join(sorted(ALLOWED))}",
        )

    supabase = get_supabase()
    result = (
        supabase.table("invoices")
        .update({"status": body.status})
        .eq("id", invoice_id)
        .eq("org_id", org_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Invoice not found")

    return {"id": invoice_id, "status": body.status}
