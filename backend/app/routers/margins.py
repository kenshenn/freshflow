"""
FreshFlow — Margin Analytics Router

GET  /api/margins/summary    Overall profit KPIs
GET  /api/margins/products   Margin per product
GET  /api/margins/customers  Profitability per customer
GET  /api/margins/spoilage   Spoilage cost breakdown
POST /api/margins/ai-summary Gemini natural language insight
"""

import logging

from fastapi import APIRouter, Depends, HTTPException

from app.dependencies.auth import get_current_org_id
from app.services.supabase_client import get_supabase
from app.services.gemini_service import generate_margin_summary

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/summary")
def get_margin_summary(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    products = (
        supabase.table("product_margin_view")
        .select("total_revenue,total_cogs,gross_profit")
        .eq("org_id", org_id)
        .execute()
        .data or []
    )
    spoilage = (
        supabase.table("spoilage_cost_view")
        .select("total_spoilage_cost")
        .eq("org_id", org_id)
        .execute()
        .data or []
    )

    total_revenue = sum(float(r["total_revenue"]) for r in products)
    total_cogs    = sum(float(r["total_cogs"])    for r in products)
    gross_profit  = sum(float(r["gross_profit"])  for r in products)
    spoilage_cost = sum(float(r["total_spoilage_cost"]) for r in spoilage)
    margin_pct    = round(gross_profit / total_revenue * 100, 2) if total_revenue else 0

    return {
        "total_revenue": total_revenue,
        "total_cogs":    total_cogs,
        "gross_profit":  gross_profit,
        "margin_pct":    margin_pct,
        "spoilage_cost": spoilage_cost,
    }


@router.get("/products")
def get_product_margins(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    result = (
        supabase.table("product_margin_view")
        .select("*")
        .eq("org_id", org_id)
        .order("gross_profit", desc=True)
        .execute()
    )
    return result.data or []


@router.get("/customers")
def get_customer_profitability(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    result = (
        supabase.table("customer_profitability_view")
        .select("*")
        .eq("org_id", org_id)
        .order("gross_profit", desc=True)
        .execute()
    )
    return result.data or []


@router.get("/spoilage")
def get_spoilage_breakdown(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    result = (
        supabase.table("spoilage_cost_view")
        .select("*")
        .eq("org_id", org_id)
        .order("total_spoilage_cost", desc=True)
        .execute()
    )
    return result.data or []


@router.post("/ai-summary")
async def ai_margin_summary(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    try:
        result = await generate_margin_summary(org_id=org_id, supabase=supabase)
        return {"summary": result}
    except Exception:
        logger.exception("ai_margin_summary failed")
        raise HTTPException(status_code=500, detail="AI summary failed")
