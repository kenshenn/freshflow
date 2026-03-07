"""
FreshFlow — Invoice Templates Router

GET    /api/invoice-templates              List active templates (with customer name)
POST   /api/invoice-templates              Create a new template
DELETE /api/invoice-templates/{id}         Soft-delete (sets is_active=False)
POST   /api/invoice-templates/{id}/generate Return prefilled invoice payload from template

Route ordering note: DELETE /{template_id} and POST /{template_id}/generate share
the same path prefix but differ by HTTP method, so FastAPI resolves them unambiguously
regardless of declaration order. There is no GET /{template_id} route in this router,
so 'generate' cannot be shadow-matched as a template_id parameter.
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ────────────────────────────────────────────────────────────

class TemplateLineItem(BaseModel):
    product_id:          str
    description:         str
    quantity:            float
    unit_of_measure:     str = "KG"
    unit_price:          float
    discount_pct:        float = 0
    sst_applicable:      bool = False
    sst_rate:            float = 0
    msic_code:           str = ""
    classification_code: str = ""


class CreateTemplateRequest(BaseModel):
    name:          str
    customer_id:   Optional[str] = None
    currency_code: str = "MYR"
    notes:         Optional[str] = None
    line_items:    list[TemplateLineItem]


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/")
def list_templates(org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()
    res = (
        supabase.table("invoice_templates")
        .select("id, name, customer_id, is_active, created_at, customer:customers(name)")
        .eq("org_id", org_id)
        .eq("is_active", True)
        .order("name")
        .execute()
    )
    return res.data or []


@router.post("/")
def create_template(
    body: CreateTemplateRequest,
    org_id: str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    supabase = get_supabase()
    payload = {
        "org_id":        org_id,
        "name":          body.name,
        "customer_id":   body.customer_id,
        "currency_code": body.currency_code,
        "notes":         body.notes,
        "line_items":    [li.model_dump() for li in body.line_items],
        "created_by":    user_id,
    }
    res = supabase.table("invoice_templates").insert(payload).execute()
    return res.data[0] if res.data else {}


@router.delete("/{template_id}")
def delete_template(
    template_id: str,
    org_id: str = Depends(get_current_org_id),
):
    supabase = get_supabase()
    supabase.table("invoice_templates") \
        .update({"is_active": False}) \
        .eq("id", template_id) \
        .eq("org_id", org_id) \
        .execute()
    return {"ok": True}


@router.post("/{template_id}/generate")
def generate_from_template(
    template_id: str,
    org_id: str = Depends(get_current_org_id),
):
    supabase = get_supabase()
    res = (
        supabase.table("invoice_templates")
        .select("*")
        .eq("id", template_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    template = res.data
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    return {
        "customer_id":   template["customer_id"],
        "currency_code": template["currency_code"],
        "notes":         template["notes"],
        "lines":         template["line_items"],
    }
