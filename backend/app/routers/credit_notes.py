"""
FreshFlow — Credit Notes Router

POST /api/credit-notes              Create credit note (optionally returns stock)
GET  /api/credit-notes?invoice_id=  List credit notes (filter by invoice)
GET  /api/credit-notes/{id}         Single credit note with lines
POST /api/credit-notes/{id}/submit  Submit to LHDN as document type "02"
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ───────────────────────────────────────────────────────────

class CreditNoteLine(BaseModel):
    original_line_id: Optional[str] = None
    product_id:       str
    batch_id:         Optional[str] = None
    description:      str
    quantity:         float
    unit_price:       float
    return_to_stock:  bool = False


class CreateCreditNoteRequest(BaseModel):
    credit_note_number:  str
    original_invoice_id: str
    issue_date:          str
    reason:              str
    lines:               list[CreditNoteLine]


class ApplyCreditRequest(BaseModel):
    invoice_id: str
    amount:     float
    notes:      str | None = None


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/", status_code=201)
def create_credit_note(
    body:    CreateCreditNoteRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    supabase = get_supabase()

    # Verify original invoice belongs to this org
    inv_result = (
        supabase.table("invoices")
        .select("id, invoice_number, customer_id, lhdn_uuid, status")
        .eq("id", body.original_invoice_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not inv_result.data:
        raise HTTPException(status_code=404, detail="Original invoice not found")
    invoice = inv_result.data

    # Calculate totals from lines (credit notes are typically SST-exempt)
    subtotal = sum(float(l.quantity) * float(l.unit_price) for l in body.lines)
    total_amount = subtotal  # Tax not applied on credit notes in most cases

    try:
        cn_result = (
            supabase.table("credit_notes")
            .insert({
                "org_id":               org_id,
                "credit_note_number":   body.credit_note_number,
                "original_invoice_id":  body.original_invoice_id,
                "customer_id":          invoice["customer_id"],
                "issue_date":           body.issue_date,
                "reason":               body.reason,
                "subtotal":             subtotal,
                "tax_amount":           0.0,
                "total_amount":         total_amount,
                "status":               "issued",
                "lhdn_status":          "draft",
                "created_by":           user_id,
            })
            .execute()
        )
    except Exception:
        logger.exception("Failed to create credit note")
        raise HTTPException(status_code=500, detail="Failed to create credit note")

    if not cn_result.data:
        raise HTTPException(status_code=500, detail="Credit note creation failed")

    cn_id = cn_result.data[0]["id"]

    # Insert lines + handle stock returns
    for line in body.lines:
        line_subtotal = float(line.quantity) * float(line.unit_price)
        supabase.table("credit_note_lines").insert({
            "credit_note_id":  cn_id,
            "org_id":          org_id,
            "original_line_id": line.original_line_id or None,
            "product_id":      line.product_id,
            "batch_id":        line.batch_id or None,
            "description":     line.description,
            "quantity":        float(line.quantity),
            "unit_price":      float(line.unit_price),
            "subtotal":        line_subtotal,
            "line_total":      line_subtotal,
            "return_to_stock": line.return_to_stock,
        }).execute()

        # Return stock to batch if requested
        if line.return_to_stock and line.batch_id:
            try:
                batch = (
                    supabase.table("stock_batches")
                    .select("current_qty, status")
                    .eq("id", line.batch_id)
                    .eq("org_id", org_id)
                    .single()
                    .execute()
                    .data
                )
                if batch:
                    new_qty = float(batch["current_qty"]) + float(line.quantity)
                    supabase.table("stock_batches").update({
                        "current_qty": new_qty,
                        "status":      "active",
                    }).eq("id", line.batch_id).execute()

                    supabase.table("inventory_logs").insert({
                        "batch_id":   line.batch_id,
                        "log_type":   "RETURN",
                        "qty_change": float(line.quantity),
                        "reason":     f"Credit note {body.credit_note_number} — goods returned",
                        "org_id":     org_id,
                    }).execute()
            except Exception:
                logger.exception("Failed to return stock for credit note line")

    return {
        "id":                 cn_id,
        "credit_note_number": body.credit_note_number,
        "status":             "issued",
        "total_amount":       total_amount,
    }


@router.get("/")
def list_credit_notes(
    invoice_id: Optional[str] = Query(default=None),
    org_id:     str            = Depends(get_current_org_id),
):
    supabase = get_supabase()
    query = (
        supabase.table("credit_notes")
        .select("*, original_invoice:invoices(invoice_number)")
        .eq("org_id", org_id)
        .order("created_at", desc=True)
    )
    if invoice_id:
        query = query.eq("original_invoice_id", invoice_id)

    result = query.execute()
    return result.data or []


@router.get("/unapplied")
def list_unapplied_credit_notes(org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()
    res = supabase.table("credit_notes") \
        .select("id, credit_note_number, customer_id, issue_date, total_amount, reason, customer:customers(id, name)") \
        .eq("org_id", org_id) \
        .eq("status", "issued") \
        .execute()
    credit_notes = res.data or []
    if not credit_notes:
        return []

    cn_ids = [cn["id"] for cn in credit_notes]

    apps_res = supabase.table("credit_applications") \
        .select("credit_note_id, amount") \
        .eq("org_id", org_id) \
        .in_("credit_note_id", cn_ids) \
        .execute()

    applied_map: dict[str, float] = {}
    for app in (apps_res.data or []):
        applied_map[app["credit_note_id"]] = applied_map.get(app["credit_note_id"], 0) + float(app["amount"])

    result = []
    for cn in credit_notes:
        applied = applied_map.get(cn["id"], 0.0)
        remaining = float(cn["total_amount"]) - applied
        if remaining > 0.005:
            result.append({**cn, "applied_amount": applied, "remaining_amount": round(remaining, 2)})

    return result


@router.post("/{cn_id}/apply")
def apply_credit_note(cn_id: str, body: ApplyCreditRequest, org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()

    cn_res = supabase.table("credit_notes") \
        .select("id, total_amount, status") \
        .eq("id", cn_id) \
        .eq("org_id", org_id) \
        .single() \
        .execute()
    cn = cn_res.data
    if not cn:
        raise HTTPException(status_code=404, detail="Credit note not found")
    if cn["status"] not in ("issued",):
        raise HTTPException(status_code=400, detail="Credit note is not in issued status")

    apps_res = supabase.table("credit_applications") \
        .select("amount") \
        .eq("credit_note_id", cn_id) \
        .eq("org_id", org_id) \
        .execute()
    already_applied = sum(float(a["amount"]) for a in (apps_res.data or []))
    remaining = float(cn["total_amount"]) - already_applied

    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    if body.amount > remaining + 0.005:
        raise HTTPException(status_code=400, detail=f"Amount exceeds remaining balance of {remaining:.2f}")

    inv_res = supabase.table("invoices") \
        .select("id, total_incl_tax, status") \
        .eq("id", body.invoice_id) \
        .eq("org_id", org_id) \
        .single() \
        .execute()
    invoice = inv_res.data
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    insert_payload = {
        "org_id":         org_id,
        "credit_note_id": cn_id,
        "invoice_id":     body.invoice_id,
        "amount":         body.amount,
        "notes":          body.notes,
    }
    app_res = supabase.table("credit_applications").insert(insert_payload).execute()

    new_remaining = remaining - body.amount
    if new_remaining < 0.005:
        supabase.table("credit_notes") \
            .update({"status": "applied"}) \
            .eq("id", cn_id) \
            .execute()

    return {"ok": True, "application": app_res.data[0] if app_res.data else insert_payload}


@router.get("/{cn_id}")
def get_credit_note(cn_id: str, org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()

    cn = (
        supabase.table("credit_notes")
        .select("*, original_invoice:invoices(invoice_number, lhdn_uuid), customer:customers(name)")
        .eq("id", cn_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not cn.data:
        raise HTTPException(status_code=404, detail="Credit note not found")

    lines = (
        supabase.table("credit_note_lines")
        .select("*, product:products(name, sku, unit_of_measure)")
        .eq("credit_note_id", cn_id)
        .eq("org_id", org_id)
        .execute()
    )

    result = cn.data
    result["lines"] = lines.data or []
    return result


@router.post("/{cn_id}/submit")
async def submit_credit_note(cn_id: str, org_id: str = Depends(get_current_org_id)):
    """Build LHDN credit note payload and submit as document type 02."""
    from app.services.lhdn_engine import build_credit_note_payload, submit_invoice

    supabase = get_supabase()

    cn = (
        supabase.table("credit_notes")
        .select("*, original_invoice:invoices(*, customer:customers(*)), customer:customers(*)")
        .eq("id", cn_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not cn.data:
        raise HTTPException(status_code=404, detail="Credit note not found")

    data = cn.data
    lines = (
        supabase.table("credit_note_lines")
        .select("*, product:products(*)")
        .eq("credit_note_id", cn_id)
        .execute()
        .data or []
    )

    org = supabase.table("organizations").select("*").eq("id", org_id).single().execute().data or {}

    payload = build_credit_note_payload(
        credit_note=data,
        customer=data["customer"] or {},
        lines=lines,
        original_invoice=data["original_invoice"] or {},
        org=org,
    )

    # Persist payload, then submit
    supabase.table("credit_notes").update({
        "json_payload": payload,
        "lhdn_status":  "pending",
    }).eq("id", cn_id).execute()

    try:
        result = await submit_invoice(cn_id, payload)
        if result.get("status") in ("validated", "submitted"):
            supabase.table("credit_notes").update({
                "lhdn_status": result.get("status"),
                "lhdn_uuid":   result.get("uuid"),
            }).eq("id", cn_id).execute()
        return result
    except ValueError as e:
        supabase.table("credit_notes").update({"lhdn_status": "rejected"}).eq("id", cn_id).execute()
        raise HTTPException(status_code=422, detail=str(e))
