"""
FreshFlow — Payments Router

POST /api/payments      Record a payment against an invoice
GET  /api/payments      List payments for an invoice (?invoice_id=...)
GET  /api/payments/all  List all payments for the org (newest first)
"""

import logging

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional

from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id, get_current_user_id



router = APIRouter()
logger = logging.getLogger(__name__)


class CreatePaymentRequest(BaseModel):
    invoice_id:       str
    payment_date:     str
    amount:           float
    payment_method:   str = "bank_transfer"
    reference_number: Optional[str] = None
    notes:            Optional[str] = None


@router.post("/", status_code=201)
async def create_payment(
    body:    CreatePaymentRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """Record a payment against an invoice. Auto-marks invoice as paid when fully settled."""
    supabase = get_supabase()
    try:
        # Verify invoice belongs to org
        inv = (
            supabase.table("invoices")
            .select("id, total_incl_tax, status")
            .eq("id", body.invoice_id)
            .eq("org_id", org_id)
            .single()
            .execute()
        )
        if not inv.data:
            raise HTTPException(404, "Invoice not found")

        # Insert payment
        payment = supabase.table("payments").insert({
            "org_id":           org_id,
            "invoice_id":       body.invoice_id,
            "payment_date":     body.payment_date,
            "amount":           body.amount,
            "payment_method":   body.payment_method,
            "reference_number": body.reference_number,
            "notes":            body.notes,
            "created_by":       user_id,
        }).execute()

        if not payment.data:
            raise HTTPException(500, "Failed to record payment")

        # Check if fully paid
        total_paid_res = (
            supabase.table("payments")
            .select("amount")
            .eq("invoice_id", body.invoice_id)
            .execute()
        )
        total_paid = sum(float(r["amount"]) for r in (total_paid_res.data or []))
        if total_paid >= float(inv.data["total_incl_tax"]):
            supabase.table("invoices").update({"status": "paid"}) \
                .eq("id", body.invoice_id).execute()

        return payment.data[0]

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Failed to create payment")
        raise HTTPException(500, str(e))


@router.get("/all")
async def list_all_payments(
    org_id:  str = Depends(get_current_org_id),
):
    """List all payments for the org, joined with invoice number and customer name."""
    supabase = get_supabase()
    try:
        result = (
            supabase.table("payments")
            .select("*, invoice:invoices(invoice_number, customer:customers(name))")
            .eq("org_id", org_id)
            .order("payment_date", desc=True)
            .execute()
        )
        return result.data or []
    except Exception:
        logger.exception("Failed to list all payments")
        raise HTTPException(500, "Failed to list payments")


@router.get("/")
async def list_payments(
    invoice_id: str,
    org_id:     str = Depends(get_current_org_id),
):
    """List all payments for a given invoice (scoped to caller's org)."""
    supabase = get_supabase()
    try:
        result = (
            supabase.table("payments")
            .select("*")
            .eq("invoice_id", invoice_id)
            .eq("org_id", org_id)
            .order("payment_date", desc=False)
            .execute()
        )
        return result.data or []
    except Exception as e:
        logger.exception("Failed to list payments")
        raise HTTPException(500, str(e))
