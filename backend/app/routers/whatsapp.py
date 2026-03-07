"""
FreshFlow — WhatsApp Business Router

POST /api/whatsapp/config              Upsert org's WhatsApp credentials
GET  /api/whatsapp/config              Fetch config (token masked)
POST /api/whatsapp/test                Verify credentials with Meta API (no save)
POST /api/whatsapp/send-invoice/{id}   Send invoice notification to customer
POST /api/whatsapp/send-reminders      Bulk-send payment reminders
GET  /api/whatsapp/messages            Message log (filterable by invoice_id)
GET  /api/whatsapp/webhook             Meta webhook verification (hub.challenge)
POST /api/whatsapp/webhook             Receive status updates from Meta
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase
from app.services.whatsapp_service import (
    get_wa_config,
    send_invoice_notification,
    send_payment_reminder,
    test_connection,
)

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ────────────────────────────────────────────────────────

class WAConfigRequest(BaseModel):
    access_token:        str
    phone_number_id:     str
    business_account_id: str | None = None


class WATestRequest(BaseModel):
    access_token:    str
    phone_number_id: str


class SendRemindersRequest(BaseModel):
    invoice_ids: list[str]


# ── Endpoints ──────────────────────────────────────────────────────────────

@router.post("/config", status_code=201)
async def upsert_wa_config(
    body:    WAConfigRequest,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    """Upsert WhatsApp credentials for the current org."""
    existing = (
        supabase.table("whatsapp_config")
        .select("org_id")
        .eq("org_id", org_id)
        .execute()
    )
    row = {
        "org_id":               org_id,
        "access_token":         body.access_token,
        "phone_number_id":      body.phone_number_id,
        "business_account_id":  body.business_account_id,
        "is_active":            True,
    }
    if existing.data:
        supabase.table("whatsapp_config").update(row).eq("org_id", org_id).execute()
    else:
        supabase.table("whatsapp_config").insert(row).execute()
    return {"ok": True}


@router.get("/config")
def get_wa_config_endpoint(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    """Return the org's WhatsApp config. Access token is masked."""
    result = (
        supabase.table("whatsapp_config")
        .select("phone_number_id,access_token,is_active,business_account_id")
        .eq("org_id", org_id)
        .execute()
    )
    if not result.data:
        return {"configured": False}

    config = result.data[0]
    token = config.get("access_token", "")
    masked = token[:8] + "••••" if len(token) > 8 else "••••"
    return {
        "configured":           True,
        "phone_number_id":      config.get("phone_number_id"),
        "token_preview":        masked,
        "is_active":            config.get("is_active", True),
        "business_account_id":  config.get("business_account_id"),
    }


@router.post("/test")
async def test_wa_credentials(body: WATestRequest):
    """Verify credentials live against Meta API. Does NOT save anything."""
    try:
        data = await test_connection(body.access_token, body.phone_number_id)
        return {
            "ok": True,
            "display_phone_number": data.get("display_phone_number"),
            "verified_name":        data.get("verified_name"),
        }
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/send-invoice/{invoice_id}")
async def send_invoice_wa(
    invoice_id: str,
    org_id:     str = Depends(get_current_org_id),
    user_id:    str = Depends(get_current_user_id),
    supabase        = Depends(get_supabase),
):
    """Send invoice_notification WhatsApp template to the invoice's customer."""
    # Verify WhatsApp is configured
    if not get_wa_config(org_id, supabase):
        raise HTTPException(400, "WhatsApp is not configured for this organisation")

    # Fetch invoice + customer
    inv_result = (
        supabase.table("invoices")
        .select("*, customer:customers(*)")
        .eq("id", invoice_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not inv_result.data:
        raise HTTPException(404, "Invoice not found")

    invoice  = inv_result.data
    customer = invoice.get("customer") or {}

    if not customer.get("phone"):
        raise HTTPException(400, "Customer has no phone number")

    try:
        result = await send_invoice_notification(
            invoice=invoice,
            customer=customer,
            org_id=org_id,
            user_id=user_id,
            supabase=supabase,
        )
        return result
    except RuntimeError as exc:
        raise HTTPException(400, str(exc))


@router.post("/send-reminders")
async def send_bulk_reminders(
    body:    SendRemindersRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
    supabase     = Depends(get_supabase),
):
    """Send payment_reminder template to multiple invoices. Returns sent/failed counts."""
    if not get_wa_config(org_id, supabase):
        raise HTTPException(400, "WhatsApp is not configured for this organisation")

    sent    = 0
    failed  = 0
    results = []

    for inv_id in body.invoice_ids:
        inv_result = (
            supabase.table("invoices")
            .select("*, customer:customers(*)")
            .eq("id", inv_id)
            .eq("org_id", org_id)
            .single()
            .execute()
        )
        if not inv_result.data:
            failed += 1
            results.append({"invoice_id": inv_id, "ok": False, "error": "Not found"})
            continue

        invoice  = inv_result.data
        customer = invoice.get("customer") or {}

        try:
            r = await send_payment_reminder(
                invoice=invoice,
                customer=customer,
                org_id=org_id,
                user_id=user_id,
                supabase=supabase,
            )
            sent += 1
            results.append({"invoice_id": inv_id, "ok": True, "phone": r["phone"]})
        except RuntimeError as exc:
            failed += 1
            results.append({"invoice_id": inv_id, "ok": False, "error": str(exc)})

    return {"sent": sent, "failed": failed, "results": results}


@router.get("/messages")
def list_wa_messages(
    invoice_id: str | None = Query(default=None),
    org_id:     str        = Depends(get_current_org_id),
    supabase               = Depends(get_supabase),
):
    """List WhatsApp messages for the org, optionally filtered by invoice_id."""
    q = (
        supabase.table("whatsapp_messages")
        .select("*")
        .eq("org_id", org_id)
        .order("sent_at", desc=True)
        .limit(50)
    )
    if invoice_id:
        q = q.eq("invoice_id", invoice_id)

    return q.execute().data or []


# ── Webhook (no auth guard — Meta calls these) ─────────────────────────────

@router.get("/webhook")
async def verify_webhook(request: Request):
    """Meta webhook verification: return hub.challenge when verify_token matches."""
    params = dict(request.query_params)
    mode         = params.get("hub.mode")
    verify_token = params.get("hub.verify_token")
    challenge    = params.get("hub.challenge")

    if mode != "subscribe" or not verify_token:
        raise HTTPException(403, "Invalid webhook verification request")

    # Look up which org has this verify_token
    supabase = get_supabase()
    result = (
        supabase.table("whatsapp_config")
        .select("org_id")
        .eq("webhook_verify_token", verify_token)
        .execute()
    )
    if not result.data:
        raise HTTPException(403, "Unknown verify_token")

    return PlainTextResponse(challenge or "")


@router.post("/webhook")
async def receive_webhook(request: Request):
    """Receive delivery/read status updates from Meta. Updates message status."""
    try:
        body = await request.json()
    except Exception:
        return {"ok": True}

    supabase = get_supabase()

    # Walk the Meta webhook payload structure
    for entry in body.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            for status_obj in value.get("statuses", []):
                msg_id  = status_obj.get("id")
                status  = status_obj.get("status")  # sent/delivered/read/failed
                if msg_id and status:
                    try:
                        supabase.table("whatsapp_messages").update({"status": status}) \
                            .eq("message_sid", msg_id).execute()
                    except Exception:
                        logger.exception("Failed to update whatsapp_messages status for %s", msg_id)

    return {"ok": True}
