"""
FreshFlow — Stock Batches Router

GET  /api/batches/fefo/{product_id}   FEFO-ordered available batches
POST /api/batches/allocate            Allocate stock using FEFO
GET  /api/batches/alerts              Batches expiring within N days
"""

from fastapi import APIRouter, Query, Depends
from pydantic import BaseModel

from app.services.fefo import allocate_fefo, get_expiry_alerts, FEFOResult
from app.dependencies.auth import get_current_org_id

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
