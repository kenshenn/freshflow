"""
FreshFlow — Price History Router

GET /api/price-history   Returns buy/sell price history for a product
                         with optional date window and 7-day rolling avg.
"""

import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends

from app.dependencies.auth import get_current_org_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("")
def get_price_history(
    product_id: str,
    days: int = 90,
    price_type: str = "both",
    org_id: str = Depends(get_current_org_id),
    supabase=Depends(get_supabase),
):
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    q = (
        supabase.table("price_history")
        .select("id, price_type, price, quantity, recorded_at, source")
        .eq("org_id", org_id)
        .eq("product_id", product_id)
        .gte("recorded_at", since)
        .order("recorded_at", desc=False)
    )

    if price_type in ("buy", "sell"):
        q = q.eq("price_type", price_type)

    rows = q.execute().data or []

    # Compute 7-day rolling average for buy prices regardless of the
    # price_type filter so callers always receive context on cost trend.
    buy_rows = [r for r in rows if r["price_type"] == "buy"]
    avg_buy_7d = None
    if buy_rows:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
        recent = [r for r in buy_rows if r["recorded_at"] >= cutoff]
        if recent:
            avg_buy_7d = round(
                sum(float(r["price"]) for r in recent) / len(recent), 4
            )

    return {"history": rows, "avg_buy_7d": avg_buy_7d}
