"""
FreshFlow — Stock Batches Router

GET  /api/batches/fefo/{product_id}   FEFO-ordered available batches
POST /api/batches/allocate            Allocate stock using FEFO
GET  /api/batches/alerts              Batches expiring within N days
"""

import logging

from fastapi import APIRouter, Query, Depends, HTTPException
from pydantic import BaseModel

from app.services.fefo import allocate_fefo, get_expiry_alerts, FEFOResult
from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter()


class AllocateRequest(BaseModel):
    product_id:   str
    required_qty: float
    warehouse_id: str | None = None


@router.post("/allocate")
def allocate_stock(
    req:    AllocateRequest,
    org_id: str = Depends(get_current_org_id),
) -> dict:
    """
    Allocate stock for a sale order using FEFO logic.
    Returns batch allocations ordered by expiry date (oldest first).
    """
    result: FEFOResult = allocate_fefo(
        product_id   = req.product_id,
        required_qty = req.required_qty,
        org_id       = org_id,
        warehouse_id = req.warehouse_id,
    )
    return {
        "allocations": [
            {
                "batch_id":      a.batch_id,
                "batch_number":  a.batch_number,
                "qty_allocated": a.qty_allocated,
                "expiry_date":   a.expiry_date.isoformat() if a.expiry_date else None,
                "warehouse_id":  a.warehouse_id,
            }
            for a in result.allocations
        ],
        "total_allocated": result.total_allocated,
        "shortfall":       result.shortfall,
        "fulfilled":       result.shortfall == 0,
    }


@router.get("/alerts")
def get_alerts(
    days:   int = Query(default=7, ge=1, le=30),
    org_id: str = Depends(get_current_org_id),
):
    """Return batches expiring within the given number of days."""
    alerts = get_expiry_alerts(org_id=org_id, days_ahead=days)
    return {"days_ahead": days, "count": len(alerts), "batches": alerts}


class TransferRequest(BaseModel):
    batch_id:        str
    to_warehouse_id: str
    qty:             float


@router.post("/transfer")
async def transfer_stock(
    body:    TransferRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
    supabase     = Depends(get_supabase),
):
    """Atomically transfer stock from one warehouse batch to another warehouse."""
    try:
        result = supabase.rpc("transfer_stock_atomic", {
            "p_org_id":          org_id,
            "p_batch_id":        body.batch_id,
            "p_to_warehouse_id": body.to_warehouse_id,
            "p_qty":             body.qty,
            "p_user_id":         user_id,
        }).execute()
        if not result.data:
            raise HTTPException(400, "Transfer failed")
        return result.data
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("transfer_stock_atomic failed")
        raise HTTPException(400, str(e))


class AdjustRequest(BaseModel):
    batch_id:   str
    log_type:   str    # 'ADJUST' | 'WASTE' | 'RETURN'
    qty_change: float  # signed: negative = reduction, positive = addition
    reason:     str


@router.post("/adjust")
def adjust_stock(
    body:    AdjustRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
    supabase     = Depends(get_supabase),
):
    """Manually adjust stock quantity (ADJUST / WASTE / RETURN)."""
    ALLOWED = {"ADJUST", "WASTE", "RETURN"}
    if body.log_type not in ALLOWED:
        raise HTTPException(400, f"log_type must be one of {sorted(ALLOWED)}")

    # Fetch batch (org-scoped)
    batch_res = supabase.table("stock_batches") \
        .select("id, current_qty, status") \
        .eq("id", body.batch_id) \
        .eq("org_id", org_id) \
        .single() \
        .execute()
    if not batch_res.data:
        raise HTTPException(404, "Batch not found")

    batch = batch_res.data
    new_qty = float(batch["current_qty"]) + body.qty_change

    if new_qty < 0:
        raise HTTPException(
            400,
            f"Adjustment would result in negative stock ({new_qty:.3f}). "
            f"Current qty: {batch['current_qty']}"
        )

    # Determine new status
    new_status = batch["status"]
    if new_qty == 0:
        new_status = "wasted" if body.log_type == "WASTE" else "depleted"
    elif batch["status"] in ("depleted", "wasted") and body.log_type == "RETURN":
        new_status = "active"

    supabase.table("stock_batches").update({
        "current_qty": new_qty,
        "status":      new_status,
        "updated_at":  "now()",
    }).eq("id", body.batch_id).eq("org_id", org_id).execute()

    log = supabase.table("inventory_logs").insert({
        "batch_id":   body.batch_id,
        "org_id":     org_id,
        "log_type":   body.log_type,
        "qty_change": body.qty_change,
        "reason":     body.reason.strip() if body.reason else None,
        "user_id":    user_id,
    }).execute()

    return {"new_qty": new_qty, "log": (log.data or [None])[0]}


# ── Batch Markdown ────────────────────────────────────────────────────────────

class MarkdownRequest(BaseModel):
    markdown_price: float


class WasteRequest(BaseModel):
    qty:   float
    notes: str | None = None


@router.patch("/{batch_id}/markdown")
def set_batch_markdown(
    batch_id: str,
    body:     MarkdownRequest,
    org_id:   str = Depends(get_current_org_id),
):
    """Set a clearance markdown price on a batch."""
    if body.markdown_price <= 0:
        raise HTTPException(status_code=400, detail="Markdown price must be positive")
    supabase = get_supabase()
    res = supabase.table("stock_batches") \
        .update({"markdown_price": body.markdown_price}) \
        .eq("id", batch_id).eq("org_id", org_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Batch not found")
    return res.data[0]


@router.patch("/{batch_id}/waste")
def record_waste(
    batch_id: str,
    body:     WasteRequest,
    org_id:   str = Depends(get_current_org_id),
    user_id:  str = Depends(get_current_user_id),
):
    """Record a waste event against a batch, clamped to available qty."""
    supabase = get_supabase()
    batch_res = supabase.table("stock_batches") \
        .select("id, current_qty, product_id") \
        .eq("id", batch_id).eq("org_id", org_id).single().execute()
    if not batch_res.data:
        raise HTTPException(status_code=404, detail="Batch not found")

    batch = batch_res.data
    qty      = min(float(body.qty), float(batch["current_qty"]))
    new_qty  = float(batch["current_qty"]) - qty

    supabase.table("stock_batches").update({
        "current_qty": new_qty,
        "status":      "wasted" if new_qty == 0 else "active",
    }).eq("id", batch_id).eq("org_id", org_id).execute()

    supabase.table("inventory_logs").insert({
        "org_id":     org_id,
        "batch_id":   batch_id,
        "log_type":   "WASTE",
        "qty_change": -qty,
        "reason":     body.notes or "Waste recorded from expiry action",
        "user_id":    user_id,
    }).execute()

    return {"ok": True, "qty_wasted": qty, "remaining": new_qty}
