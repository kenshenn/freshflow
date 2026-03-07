"""
FreshFlow — WhatsApp Business Cloud API Service

Handles all Meta Graph API calls for sending WhatsApp templates.
Credentials are stored per-org in the whatsapp_config DB table.
"""

from __future__ import annotations

import logging
import re
from datetime import date
from typing import Any

import httpx

logger = logging.getLogger(__name__)

META_API_BASE = "https://graph.facebook.com/v21.0"


# ─────────────────────────────────────────────────────────────────
# Phone normalisation
# ─────────────────────────────────────────────────────────────────

def format_phone_e164(phone: str) -> str:
    """Normalise a Malaysian phone number to E.164 format (+60XXXXXXXXX)."""
    digits = re.sub(r"\D", "", phone)
    if digits.startswith("60"):
        return f"+{digits}"
    if digits.startswith("0"):
        return f"+6{digits}"
    return f"+{digits}"


# ─────────────────────────────────────────────────────────────────
# Credential fetching
# ─────────────────────────────────────────────────────────────────

def get_wa_config(org_id: str, supabase) -> dict[str, Any] | None:
    """Fetch WhatsApp credentials for an org. Returns None if not configured."""
    result = (
        supabase.table("whatsapp_config")
        .select("access_token,phone_number_id,is_active")
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    return result.data if result.data and result.data.get("is_active") else None


# ─────────────────────────────────────────────────────────────────
# Core Meta API calls
# ─────────────────────────────────────────────────────────────────

async def send_template(
    *,
    access_token: str,
    phone_number_id: str,
    to_phone: str,
    template_name: str,
    language_code: str = "en",
    components: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """POST a template message via Meta Business Cloud API."""
    payload: dict[str, Any] = {
        "messaging_product": "whatsapp",
        "to": to_phone,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": language_code},
        },
    }
    if components:
        payload["template"]["components"] = components

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{META_API_BASE}/{phone_number_id}/messages",
            json=payload,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json",
            },
            timeout=15,
        )

    if resp.status_code not in (200, 201):
        raise RuntimeError(f"Meta API error {resp.status_code}: {resp.text}")

    return resp.json()


async def test_connection(access_token: str, phone_number_id: str) -> dict[str, Any]:
    """Verify credentials by fetching the phone number details from Meta."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{META_API_BASE}/{phone_number_id}",
            params={"fields": "display_phone_number,verified_name"},
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=10,
        )
    if resp.status_code != 200:
        raise RuntimeError(f"Meta API error {resp.status_code}: {resp.text}")
    return resp.json()


# ─────────────────────────────────────────────────────────────────
# High-level send helpers
# ─────────────────────────────────────────────────────────────────

async def send_invoice_notification(
    *,
    invoice: dict[str, Any],
    customer: dict[str, Any],
    org_id: str,
    user_id: str,
    supabase,
) -> dict[str, Any]:
    """Send invoice_notification template to customer. Logs to whatsapp_messages."""
    config = get_wa_config(org_id, supabase)
    if not config:
        raise RuntimeError("WhatsApp is not configured for this organisation")

    phone_raw = customer.get("phone") or ""
    if not phone_raw:
        raise RuntimeError("Customer has no phone number")

    phone = format_phone_e164(phone_raw)

    components = [{
        "type": "body",
        "parameters": [
            {"type": "text", "text": customer.get("name", "")},
            {"type": "text", "text": invoice.get("invoice_number", "")},
            {"type": "text", "text": f"MYR {float(invoice.get('total_incl_tax', 0)):.2f}"},
            {"type": "text", "text": str(invoice.get("due_date", ""))},
        ],
    }]

    try:
        result = await send_template(
            access_token=config["access_token"],
            phone_number_id=config["phone_number_id"],
            to_phone=phone,
            template_name="invoice_notification",
            components=components,
        )
        message_sid = result.get("messages", [{}])[0].get("id")
        status = "sent"
        error_msg = None
    except RuntimeError as exc:
        message_sid = None
        status = "failed"
        error_msg = str(exc)

    # Log to whatsapp_messages
    supabase.table("whatsapp_messages").insert({
        "org_id":        org_id,
        "invoice_id":    invoice.get("id"),
        "customer_id":   customer.get("id"),
        "phone_to":      phone,
        "template_name": "invoice_notification",
        "message_sid":   message_sid,
        "status":        status,
        "error_message": error_msg,
        "sent_by":       user_id,
    }).execute()

    if status == "failed":
        raise RuntimeError(error_msg)

    return {"phone": phone, "message_sid": message_sid, "status": status}


async def send_payment_reminder(
    *,
    invoice: dict[str, Any],
    customer: dict[str, Any],
    org_id: str,
    user_id: str,
    supabase,
) -> dict[str, Any]:
    """Send payment_reminder template. Calculates days_overdue from due_date."""
    config = get_wa_config(org_id, supabase)
    if not config:
        raise RuntimeError("WhatsApp is not configured for this organisation")

    phone_raw = customer.get("phone") or ""
    if not phone_raw:
        raise RuntimeError("Customer has no phone number")

    phone = format_phone_e164(phone_raw)

    due_date_str = invoice.get("due_date") or ""
    days_overdue = 0
    if due_date_str:
        try:
            due_dt = date.fromisoformat(due_date_str)
            days_overdue = max(0, (date.today() - due_dt).days)
        except ValueError:
            pass

    components = [{
        "type": "body",
        "parameters": [
            {"type": "text", "text": customer.get("name", "")},
            {"type": "text", "text": invoice.get("invoice_number", "")},
            {"type": "text", "text": f"MYR {float(invoice.get('total_incl_tax', 0)):.2f}"},
            {"type": "text", "text": str(days_overdue)},
        ],
    }]

    try:
        result = await send_template(
            access_token=config["access_token"],
            phone_number_id=config["phone_number_id"],
            to_phone=phone,
            template_name="payment_reminder",
            components=components,
        )
        message_sid = result.get("messages", [{}])[0].get("id")
        status = "sent"
        error_msg = None
    except RuntimeError as exc:
        message_sid = None
        status = "failed"
        error_msg = str(exc)

    supabase.table("whatsapp_messages").insert({
        "org_id":        org_id,
        "invoice_id":    invoice.get("id"),
        "customer_id":   customer.get("id"),
        "phone_to":      phone,
        "template_name": "payment_reminder",
        "message_sid":   message_sid,
        "status":        status,
        "error_message": error_msg,
        "sent_by":       user_id,
    }).execute()

    if status == "failed":
        raise RuntimeError(error_msg)

    return {"phone": phone, "message_sid": message_sid, "status": status, "days_overdue": days_overdue}
