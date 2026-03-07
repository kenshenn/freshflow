"""
FreshFlow — Invoices Router

GET   /api/invoices              List invoices (with filters)
GET   /api/invoices/{id}         Single invoice with line items
POST  /api/invoices              Create invoice atomically (invoice + line items + stock deduction)
PATCH /api/invoices/{id}/status  Update payment status (draft/issued/paid/overdue/cancelled)
"""

import logging

from fastapi import APIRouter, Query, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional
from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id, get_current_user_id

logger = logging.getLogger(__name__)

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
    discount_pct:        float = 0
    discount_amount:     float = 0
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
    currency_code:   Optional[str] = "MYR"
    exchange_rate:   Optional[float] = 1.0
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
async def create_invoice(
    body:    CreateInvoiceRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """Atomically create an invoice, its line items, and deduct stock via PostgreSQL function."""
    supabase = get_supabase()

    # Build invoice dict for the RPC
    invoice_dict = {
        "invoice_number":  body.invoice_number,
        "customer_id":     body.customer_id,
        "invoice_date":    body.invoice_date,
        "due_date":        body.due_date,
        "subtotal":        float(body.subtotal),
        "discount_amount": float(body.discount_amount),
        "total_excl_tax":  float(body.total_excl_tax),
        "tax_amount":      float(body.tax_amount),
        "total_incl_tax":  float(body.total_incl_tax),
        "currency_code":   body.currency_code or "MYR",
        "exchange_rate":   float(body.exchange_rate or 1),
        "notes":           body.notes,
        "status":          "draft",
    }

    lines_list = [
        {
            "product_id":      line.product_id,
            "batch_id":        line.batch_id or "",
            "description":     line.description or "",
            "quantity":        float(line.quantity),
            "unit_price":      float(line.unit_price),
            "discount_pct":    float(line.discount_pct),
            "discount_amount": float(line.discount_amount),
            "line_total_excl": float(line.subtotal),
            "sst_applicable":  bool(line.sst_applicable),
            "sst_rate":        float(line.sst_rate or 0),
            "sst_amount":      float(line.sst_amount),
            "line_total_incl": float(line.line_total),
        }
        for line in body.lines
    ]

    try:
        result = supabase.rpc("create_invoice_atomic", {
            "p_org_id":     org_id,
            "p_created_by": user_id,
            "p_invoice":    invoice_dict,
            "p_lines":      lines_list,
        }).execute()
    except Exception as e:
        logger.exception("create_invoice_atomic RPC failed")
        raise HTTPException(status_code=500, detail=str(e))

    if not result.data:
        raise HTTPException(status_code=500, detail="Invoice creation failed")

    invoice_id = result.data["invoice_id"]

    # Fetch and return the created invoice
    inv = (
        supabase.table("invoices")
        .select("id, invoice_number, status, lhdn_status")
        .eq("id", invoice_id)
        .single()
        .execute()
    )
    return inv.data or {"id": invoice_id, "invoice_number": body.invoice_number}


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
