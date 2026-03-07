from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from datetime import datetime, timedelta, timezone
import secrets

from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id

router = APIRouter(prefix="/portal", tags=["Portal"])


class GenerateTokenRequest(BaseModel):
    customer_id: str
    days_valid:  int = 30


@router.post("/generate-token", status_code=201)
def generate_portal_token(body: GenerateTokenRequest, org_id: str = Depends(get_current_org_id)):
    """Authenticated: generate or refresh a portal link token for a customer."""
    supabase = get_supabase()

    token      = secrets.token_hex(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(days=body.days_valid)).isoformat()

    res = supabase.table("customer_portal_tokens").insert({
        "org_id":      org_id,
        "customer_id": body.customer_id,
        "token":       token,
        "expires_at":  expires_at,
    }).execute()

    if not res.data:
        raise HTTPException(status_code=500, detail="Failed to generate portal token")

    return {"token": token, "expires_at": expires_at}


@router.get("/{token}")
def get_portal_data(token: str):
    """Public endpoint — no auth. Validates token, returns customer statement data."""
    supabase = get_supabase()

    tok_res = (
        supabase.table("customer_portal_tokens")
        .select("id, org_id, customer_id, expires_at")
        .eq("token", token)
        .single()
        .execute()
    )
    tok = tok_res.data
    if not tok:
        raise HTTPException(status_code=404, detail="Invalid or expired link")

    expires_at = datetime.fromisoformat(tok["expires_at"].replace("Z", "+00:00"))
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This link has expired")

    supabase.table("customer_portal_tokens") \
        .update({"last_accessed": datetime.now(timezone.utc).isoformat()}) \
        .eq("id", tok["id"]) \
        .execute()

    org_id      = tok["org_id"]
    customer_id = tok["customer_id"]

    cust_res = (
        supabase.table("customers")
        .select("id, name, email, phone, billing_address, billing_city, billing_state, billing_postcode, payment_terms_days, credit_limit")
        .eq("id", customer_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    customer = cust_res.data

    org_res = (
        supabase.table("organizations")
        .select("name, tin_number, brn_ssm")
        .eq("id", org_id)
        .single()
        .execute()
    )
    org = org_res.data

    inv_res = (
        supabase.table("invoices")
        .select("id, invoice_number, invoice_date, due_date, total_incl_tax, status, currency_code")
        .eq("customer_id", customer_id)
        .eq("org_id", org_id)
        .not_.in_("status", ["draft", "cancelled"])
        .order("invoice_date", desc=True)
        .execute()
    )
    invoices = inv_res.data or []

    invoice_ids = [i["id"] for i in invoices]
    payments_map: dict[str, float] = {}
    if invoice_ids:
        pay_res = (
            supabase.table("payments")
            .select("invoice_id, amount")
            .in_("invoice_id", invoice_ids)
            .execute()
        )
        for p in (pay_res.data or []):
            payments_map[p["invoice_id"]] = payments_map.get(p["invoice_id"], 0) + float(p["amount"])

    rows = []
    for inv in invoices:
        paid        = payments_map.get(inv["id"], 0.0)
        outstanding = max(0, float(inv["total_incl_tax"]) - paid)
        rows.append({**inv, "paid": paid, "outstanding": outstanding})

    return {
        "customer": customer,
        "org":      org,
        "invoices": rows,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
