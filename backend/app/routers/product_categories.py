"""
FreshFlow — Product Categories Router

GET    /api/product-categories/       List org's categories
POST   /api/product-categories/       Create a category
PATCH  /api/product-categories/{id}   Rename / reorder
DELETE /api/product-categories/{id}   Delete (warns if products use it)
"""

import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


class CreateCategoryRequest(BaseModel):
    name:       str
    color:      str = "gray"
    sort_order: int = 0


class UpdateCategoryRequest(BaseModel):
    name:       str | None = None
    color:      str | None = None
    sort_order: int | None = None


@router.get("/")
def list_categories(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    result = (
        supabase.table("product_categories")
        .select("*")
        .eq("org_id", org_id)
        .order("sort_order")
        .order("name")
        .execute()
    )
    return result.data or []


@router.post("/", status_code=201)
def create_category(
    body:    CreateCategoryRequest,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Category name is required")

    result = supabase.table("product_categories").insert({
        "org_id":     org_id,
        "name":       name,
        "color":      body.color,
        "sort_order": body.sort_order,
    }).execute()
    return result.data[0]


@router.patch("/{category_id}")
def update_category(
    category_id: str,
    body:        UpdateCategoryRequest,
    org_id:      str = Depends(get_current_org_id),
    supabase         = Depends(get_supabase),
):
    update: dict = {}
    if body.name is not None:
        name = body.name.strip()
        if not name:
            raise HTTPException(400, "Category name cannot be empty")
        update["name"] = name
    if body.color is not None:
        update["color"] = body.color
    if body.sort_order is not None:
        update["sort_order"] = body.sort_order
    if not update:
        raise HTTPException(400, "No fields to update")

    result = (
        supabase.table("product_categories")
        .update(update)
        .eq("id", category_id)
        .eq("org_id", org_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(404, "Category not found")
    return result.data[0]


@router.delete("/{category_id}", status_code=204)
def delete_category(
    category_id: str,
    org_id:      str = Depends(get_current_org_id),
    supabase         = Depends(get_supabase),
):
    used = (
        supabase.table("products")
        .select("id")
        .eq("category_id", category_id)
        .eq("org_id", org_id)
        .limit(1)
        .execute()
    )
    if used.data:
        raise HTTPException(
            409,
            "Category is used by one or more products — reassign those products first",
        )
    supabase.table("product_categories").delete() \
        .eq("id", category_id).eq("org_id", org_id).execute()
    return None
