"""
FreshFlow — Warehouses Router

GET    /api/warehouses              List warehouses (active by default)
POST   /api/warehouses              Create warehouse
PATCH  /api/warehouses/{id}         Update name / type / capacity / is_active
DELETE /api/warehouses/{id}         Soft-deactivate (refuses if active batches exist)
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()

ALLOWED_TYPES = {"cold_room", "dry_storage", "vehicle", "other"}


class CreateWarehouseRequest(BaseModel):
    name:        str
    type:        str   = "dry_storage"
    capacity_kg: Optional[float] = None


class UpdateWarehouseRequest(BaseModel):
    name:        Optional[str]   = None
    type:        Optional[str]   = None
    capacity_kg: Optional[float] = None
    is_active:   Optional[bool]  = None


@router.get("/")
def list_warehouses(
    include_inactive: bool = False,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    q = supabase.table("warehouses").select("*").eq("org_id", org_id)
    if not include_inactive:
        q = q.eq("is_active", True)
    return q.order("name").execute().data or []


@router.post("/", status_code=201)
def create_warehouse(
    body:    CreateWarehouseRequest,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    if body.type not in ALLOWED_TYPES:
        raise HTTPException(400, f"type must be one of {sorted(ALLOWED_TYPES)}")
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "name is required")

    try:
        result = supabase.table("warehouses").insert({
            "org_id":      org_id,
            "name":        name,
            "type":        body.type,
            "capacity_kg": body.capacity_kg,
            "is_active":   True,
        }).execute()
    except Exception:
        logger.exception("Failed to create warehouse")
        raise HTTPException(500, "Failed to create warehouse")

    return result.data[0]


@router.patch("/{warehouse_id}")
def update_warehouse(
    warehouse_id: str,
    body:    UpdateWarehouseRequest,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    updates = body.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(400, "No fields to update")
    if "type" in updates and updates["type"] not in ALLOWED_TYPES:
        raise HTTPException(400, f"type must be one of {sorted(ALLOWED_TYPES)}")

    result = supabase.table("warehouses").update(updates) \
        .eq("id", warehouse_id).eq("org_id", org_id).execute()
    if not result.data:
        raise HTTPException(404, "Warehouse not found")
    return result.data[0]


@router.delete("/{warehouse_id}", status_code=204)
def deactivate_warehouse(
    warehouse_id: str,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    # Refuse if active stock batches still assigned here
    batches = supabase.table("stock_batches") \
        .select("id", count="exact") \
        .eq("warehouse_id", warehouse_id) \
        .eq("org_id", org_id) \
        .eq("status", "active") \
        .execute()

    count = batches.count or 0
    if count > 0:
        raise HTTPException(
            409,
            f"Cannot deactivate: {count} active batch(es) are stored in this warehouse. "
            "Transfer or deplete them first."
        )

    supabase.table("warehouses").update({"is_active": False}) \
        .eq("id", warehouse_id).eq("org_id", org_id).execute()
