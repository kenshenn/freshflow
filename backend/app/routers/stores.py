"""
FreshFlow — Stores Router (B2C Retail)

GET  /api/stores                          List active stores with warehouse join
POST /api/stores                          Create a new store
GET  /api/stores/{store_id}/sessions      List sessions for a store (desc date)
POST /api/stores/sessions/{sid}/complete  Reconcile session → inventory logs + stock updates

Discount logic (per item):
    effective_price = (retail_price - discount_amount) * (1 - discount_pct / 100)
    Either field may be 0; both default to 0 (no discount).

Shrinkage logic (per store):
    gap = qty_brought - qty_sold - qty_returned - qty_wasted
    If gap > 0  →  auto-log as WASTE in inventory_logs
    If gap > qty_brought * (shrinkage_tolerance_pct / 100)  →  flag in response
"""

import logging
from datetime import timezone, datetime
from decimal import Decimal

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field

from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id

logger = logging.getLogger(__name__)

router = APIRouter()


# ── Request models ─────────────────────────────────────────────────────────

class CreateStoreRequest(BaseModel):
    name:                    str
    type:                    str = Field(..., pattern="^(night_market|retail_shop|kiosk|pop_up|other)$")
    location:                str | None = None
    warehouse_id:            str | None = None
    retail_markup:           float = 1.3
    shrinkage_tolerance_pct: float = 3.0
    notes:                   str | None = None


# ── Helpers ────────────────────────────────────────────────────────────────

def effective_price(retail_price: float, discount_amount: float, discount_pct: float) -> Decimal:
    """Return the per-unit price after applying both discount fields."""
    price = Decimal(str(retail_price)) - Decimal(str(discount_amount))
    price = max(Decimal("0"), price)
    price = price * (1 - Decimal(str(discount_pct)) / 100)
    return max(Decimal("0"), price)


# ── Endpoints ──────────────────────────────────────────────────────────────

@router.get("")
def list_stores(org_id: str = Depends(get_current_org_id)) -> dict:
    """Return all active stores with their assigned warehouse."""
    sb = get_supabase()
    resp = (
        sb.table("stores")
        .select("*, warehouse:warehouses(id, name, type)")
        .eq("org_id", org_id)
        .eq("is_active", True)
        .order("name")
        .execute()
    )
    return {"stores": resp.data or []}


@router.post("")
def create_store(
    req:    CreateStoreRequest,
    org_id: str = Depends(get_current_org_id),
) -> dict:
    """Create a new store entity."""
    sb = get_supabase()
    payload = {
        "org_id":                  org_id,
        "name":                    req.name,
        "type":                    req.type,
        "location":                req.location,
        "warehouse_id":            req.warehouse_id,
        "retail_markup":           req.retail_markup,
        "shrinkage_tolerance_pct": req.shrinkage_tolerance_pct,
        "notes":                   req.notes,
        "is_active":               True,
    }
    resp = sb.table("stores").insert(payload).select().execute()
    if not resp.data:
        raise HTTPException(status_code=500, detail="Failed to create store")
    return {"store": resp.data[0]}


@router.get("/{store_id}/sessions")
def list_sessions(
    store_id: str,
    org_id:   str = Depends(get_current_org_id),
) -> dict:
    """Return all sessions for a store, newest first."""
    sb = get_supabase()
    resp = (
        sb.table("store_sessions")
        .select("*")
        .eq("org_id", org_id)
        .eq("store_id", store_id)
        .order("session_date", desc=True)
        .execute()
    )
    return {"sessions": resp.data or []}


@router.post("/sessions/{sid}/complete")
def complete_session(
    sid:    str,
    org_id: str = Depends(get_current_org_id),
) -> dict:
    """
    Reconcile a store session:

    1. Verify session belongs to org and status is planned / active
    2. Fetch the store's shrinkage_tolerance_pct
    3. Fetch all session items
    4. For each item:
       a. qty_sold > 0    → OUT log using effective_price (after discounts)
       b. qty_wasted > 0  → WASTE log
       c. qty_returned > 0→ TRANSFER log
       d. gap = qty_brought − sold − returned − wasted
          gap > 0  → WASTE log (natural shrinkage)
          gap > tolerance → add to shrinkage_warnings list
       e. stock_batches.current_qty -= (qty_sold + qty_wasted + gap)
    5. UPDATE store_sessions: status=completed, total_revenue=SUM(effective revenue)
    """
    sb  = get_supabase()
    now = datetime.now(timezone.utc).isoformat()

    # ── 1. Fetch session (scoped to org) ───────────────────────────────────
    sess_resp = (
        sb.table("store_sessions")
        .select("*, store:stores(shrinkage_tolerance_pct)")
        .eq("id", sid)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not sess_resp.data:
        raise HTTPException(status_code=404, detail="Session not found")

    session = sess_resp.data
    if session["status"] not in ("planned", "active"):
        raise HTTPException(
            status_code=400,
            detail=f"Session is already '{session['status']}' — cannot reconcile",
        )

    # ── 2. Shrinkage tolerance from store ──────────────────────────────────
    store_data              = session.get("store") or {}
    shrinkage_tolerance_pct = float(store_data.get("shrinkage_tolerance_pct") or 3.0)

    # ── 3. Fetch session items ─────────────────────────────────────────────
    items_resp = (
        sb.table("store_session_items")
        .select("*, batch:stock_batches(id, current_qty, warehouse_id)")
        .eq("session_id", sid)
        .execute()
    )
    items = items_resp.data or []

    if not items:
        raise HTTPException(status_code=400, detail="Session has no items to reconcile")

    total_revenue      = Decimal("0")
    logs_to_insert     = []
    batch_updates: dict[str, float] = {}   # batch_id → total qty to deduct
    shrinkage_warnings: list[dict]  = []

    # ── 4. Build log entries ───────────────────────────────────────────────
    for item in items:
        batch      = item.get("batch") or {}
        batch_id   = item["batch_id"]

        qty_brought  = float(item["qty_brought"])
        qty_sold     = float(item["qty_sold"])
        qty_returned = float(item["qty_returned"])
        qty_wasted   = float(item["qty_wasted"])
        retail_price = float(item["retail_price"])
        disc_pct     = float(item.get("discount_pct")    or 0)
        disc_amt     = float(item.get("discount_amount") or 0)

        eff_price = effective_price(retail_price, disc_amt, disc_pct)
        total_revenue += Decimal(str(qty_sold)) * eff_price

        # Natural shrinkage gap
        accounted = qty_sold + qty_returned + qty_wasted
        gap       = max(0.0, round(qty_brought - accounted, 6))

        # Total deduction from batch
        deduct = qty_sold + qty_wasted + gap
        batch_updates[batch_id] = batch_updates.get(batch_id, 0.0) + deduct

        # OUT log for sales
        if qty_sold > 0:
            logs_to_insert.append({
                "org_id":         org_id,
                "batch_id":       batch_id,
                "log_type":       "OUT",
                "qty_change":     -qty_sold,
                "unit_price":     float(eff_price),
                "reference_id":   sid,
                "reference_type": "store_session",
                "reason":         _sale_reason(sid, disc_pct, disc_amt),
            })

        # WASTE log for explicit waste
        if qty_wasted > 0:
            logs_to_insert.append({
                "org_id":         org_id,
                "batch_id":       batch_id,
                "log_type":       "WASTE",
                "qty_change":     -qty_wasted,
                "reference_id":   sid,
                "reference_type": "store_session",
                "reason":         f"Wasted at store — session {sid[:8]}",
            })

        # TRANSFER log for returns
        if qty_returned > 0:
            logs_to_insert.append({
                "org_id":            org_id,
                "batch_id":          batch_id,
                "log_type":          "TRANSFER",
                "qty_change":        0,
                "reference_id":      sid,
                "reference_type":    "store_session",
                "reason":            f"Returned from store — session {sid[:8]}",
                "from_warehouse_id": batch.get("warehouse_id"),
            })

        # WASTE log for natural shrinkage gap
        if gap > 0:
            tolerance_qty  = qty_brought * shrinkage_tolerance_pct / 100
            over_tolerance = gap > tolerance_qty + 1e-6

            logs_to_insert.append({
                "org_id":         org_id,
                "batch_id":       batch_id,
                "log_type":       "WASTE",
                "qty_change":     -gap,
                "reference_id":   sid,
                "reference_type": "store_session",
                "reason":         (
                    f"Natural shrinkage — session {sid[:8]}"
                    + (" [EXCEEDS TOLERANCE]" if over_tolerance else "")
                ),
            })

            if over_tolerance:
                shrinkage_warnings.append({
                    "batch_id":      batch_id,
                    "qty_brought":   qty_brought,
                    "gap":           gap,
                    "tolerance_qty": round(tolerance_qty, 4),
                    "tolerance_pct": shrinkage_tolerance_pct,
                })

    # ── 5. Insert inventory logs ───────────────────────────────────────────
    if logs_to_insert:
        sb.table("inventory_logs").insert(logs_to_insert).execute()

    # ── 6. Update stock_batches.current_qty ───────────────────────────────
    for batch_id, deduct_qty in batch_updates.items():
        if deduct_qty > 0:
            b_resp = (
                sb.table("stock_batches")
                .select("current_qty")
                .eq("id", batch_id)
                .single()
                .execute()
            )
            if b_resp.data:
                new_qty    = max(0.0, float(b_resp.data["current_qty"]) - deduct_qty)
                new_status = "depleted" if new_qty == 0 else "active"
                sb.table("stock_batches").update({
                    "current_qty": new_qty,
                    "status":      new_status,
                }).eq("id", batch_id).execute()

    # ── 7. Mark session completed ──────────────────────────────────────────
    sb.table("store_sessions").update({
        "status":        "completed",
        "total_revenue": float(total_revenue),
        "updated_at":    now,
    }).eq("id", sid).execute()

    return {
        "success":            True,
        "session_id":         sid,
        "total_revenue":      float(total_revenue),
        "logs_created":       len(logs_to_insert),
        "batches_updated":    len(batch_updates),
        "shrinkage_warnings": shrinkage_warnings,
    }


# ── Private helpers ────────────────────────────────────────────────────────

def _sale_reason(sid: str, disc_pct: float, disc_amt: float) -> str:
    parts = [f"Retail sale — session {sid[:8]}"]
    if disc_pct > 0:
        parts.append(f"{disc_pct:.1f}% discount")
    if disc_amt > 0:
        parts.append(f"RM{disc_amt:.2f} off")
    return ", ".join(parts)
