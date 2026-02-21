"""
FreshFlow — FEFO (First-Expired, First-Out) Allocation Service

Given a product and a required quantity, this service selects batches
in expiry-date-ascending order (oldest first) to minimise waste.
"""

from __future__ import annotations
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.services.supabase_client import get_supabase


@dataclass
class BatchAllocation:
    batch_id:      str
    batch_number:  str
    qty_allocated: float
    expiry_date:   date | None
    warehouse_id:  str | None


@dataclass
class FEFOResult:
    allocations:    list[BatchAllocation]
    total_allocated: float
    shortfall:       float   # > 0 if stock insufficient


def allocate_fefo(
    product_id:   str,
    required_qty: float,
    org_id:       str,
    warehouse_id: str | None = None,
) -> FEFOResult:
    """
    Select batches for a product using FEFO ordering.

    Args:
        product_id:   UUID of the product.
        required_qty: Total quantity to fulfil.
        org_id:       Organization scope — only considers batches belonging to this org.
        warehouse_id: Optional — restrict to a specific warehouse.

    Returns:
        FEFOResult with a list of BatchAllocation objects.
    """
    supabase = get_supabase()

    query = (
        supabase.table("stock_batches")
        .select("id, batch_number, current_qty, expiry_date, warehouse_id")
        .eq("org_id", org_id)
        .eq("product_id", product_id)
        .eq("status", "active")
        .gt("current_qty", 0)
        .order("expiry_date", desc=False, nulls_first=False)   # oldest expiry first
        .order("stocking_date", desc=False)                    # then oldest receipt
    )

    if warehouse_id:
        query = query.eq("warehouse_id", warehouse_id)

    result = query.execute()
    batches: list[dict[str, Any]] = result.data or []

    allocations: list[BatchAllocation] = []
    remaining = required_qty

    for batch in batches:
        if remaining <= 0:
            break
        available = float(batch["current_qty"])
        allocated = min(available, remaining)

        allocations.append(BatchAllocation(
            batch_id      = batch["id"],
            batch_number  = batch["batch_number"],
            qty_allocated = allocated,
            expiry_date   = date.fromisoformat(batch["expiry_date"]) if batch.get("expiry_date") else None,
            warehouse_id  = batch.get("warehouse_id"),
        ))
        remaining -= allocated

    return FEFOResult(
        allocations     = allocations,
        total_allocated = required_qty - remaining,
        shortfall       = max(0.0, remaining),
    )


def get_expiry_alerts(org_id: str, days_ahead: int = 7) -> list[dict[str, Any]]:
    """Return active batches expiring within `days_ahead` calendar days, scoped to org."""
    supabase = get_supabase()
    from datetime import timedelta
    cutoff = (date.today() + timedelta(days=days_ahead)).isoformat()

    result = (
        supabase.table("fefo_stock_view")
        .select("*")
        .eq("org_id", org_id)
        .lte("expiry_date", cutoff)
        .in_("freshness_status", ["critical", "warning"])
        .order("days_until_expiry", desc=False)
        .execute()
    )
    return result.data or []
