"""
FreshFlow — LHDN MyInvois API Router

POST /api/lhdn/submit        Submit an invoice to LHDN
GET  /api/lhdn/status/{id}   Poll validation status
POST /api/lhdn/cancel/{id}   Cancel a validated invoice
"""

import logging

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Any

from app.services.lhdn_engine import submit_invoice, poll_invoice_status, build_payload
from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id

logger = logging.getLogger(__name__)

router = APIRouter()


class SubmitRequest(BaseModel):
    invoice_id: str
    payload:    dict[str, Any] | None = None   # if None, build from DB


class SubmitResponse(BaseModel):
    status:    str
    uin:       str | None = None
    uuid:      str | None = None
    simulated: bool = False


@router.post("/submit", response_model=SubmitResponse)
async def submit_to_lhdn(
    req:    SubmitRequest,
    org_id: str = Depends(get_current_org_id),
):
    """Submit an invoice to LHDN MyInvois. Builds the payload from DB if not provided."""
    supabase = get_supabase()

    # Fetch invoice + customer + line items (scoped to caller's org)
    inv_result = (
        supabase.table("invoices")
        .select("*, customer:customers(*), line_items:invoice_line_items(*)")
        .eq("id", req.invoice_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not inv_result.data:
        raise HTTPException(status_code=404, detail="Invoice not found")

    invoice  = inv_result.data
    customer = invoice.pop("customer", {})
    lines    = invoice.pop("line_items", [])

    if invoice.get("lhdn_status") == "validated":
        raise HTTPException(status_code=409, detail="Invoice already validated by LHDN")

    # Fetch the org record for multi-tenant supplier details
    org_result = supabase.table("organizations").select("*") \
        .eq("id", org_id).single().execute()
    org = org_result.data or {}

    # Build payload if not provided
    payload = req.payload or build_payload(invoice, customer, lines, org)

    result = await submit_invoice(req.invoice_id, payload)
    return SubmitResponse(**result)


@router.get("/status/{invoice_id}")
async def get_lhdn_status(invoice_id: str, org_id: str = Depends(get_current_org_id)):
    """Fetch and refresh the LHDN validation status for an invoice."""
    supabase = get_supabase()
    inv = (
        supabase.table("invoices")
        .select("id, lhdn_status, lhdn_uuid, lhdn_uin, lhdn_submission_dt, lhdn_validation_dt")
        .eq("id", invoice_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not inv.data:
        raise HTTPException(status_code=404, detail="Invoice not found")

    data = inv.data
    if data["lhdn_status"] == "submitted" and data.get("lhdn_uuid"):
        refreshed = await poll_invoice_status(invoice_id, data["lhdn_uuid"])
        data["lhdn_status"] = refreshed.get("status", data["lhdn_status"])

    return data


@router.post("/cancel/{invoice_id}")
async def cancel_lhdn_invoice(
    invoice_id: str,
    reason:     str = "Cancelled by user",
    org_id:     str = Depends(get_current_org_id),
):
    """
    Cancel a validated LHDN invoice.
    Note: LHDN only allows cancellation within 72 hours of validation.
    """
    supabase = get_supabase()
    inv = (
        supabase.table("invoices")
        .select("id, lhdn_status, lhdn_uuid")
        .eq("id", invoice_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not inv.data:
        raise HTTPException(status_code=404, detail="Invoice not found")

    if inv.data["lhdn_status"] not in ("validated", "submitted"):
        raise HTTPException(status_code=400, detail="Only submitted/validated invoices can be cancelled")

    # In production: call LHDN cancellation API
    supabase.table("invoices").update({
        "lhdn_status": "cancelled",
        "status":      "cancelled",
    }).eq("id", invoice_id).execute()

    return {"status": "cancelled", "invoice_id": invoice_id}
