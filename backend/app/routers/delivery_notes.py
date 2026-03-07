"""
FreshFlow — Delivery Notes Router

GET  /api/delivery-notes/          List delivery notes (filter by status / invoice)
POST /api/delivery-notes/          Create delivery note (optionally from invoice)
GET  /api/delivery-notes/{id}      Detail with lines
PATCH /api/delivery-notes/{id}/status  Update status (dispatched/delivered/returned)
DELETE /api/delivery-notes/{id}    Delete draft only
"""

import logging
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from typing import Optional

from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()

ALLOWED_TRANSITIONS = {
    "draft":      {"dispatched"},
    "dispatched": {"delivered", "returned"},
    "delivered":  set(),
    "returned":   set(),
}


class DNLineInput(BaseModel):
    invoice_line_id: Optional[str] = None
    product_id:      str
    batch_id:        Optional[str] = None
    description:     str
    quantity:        float
    unit_of_measure: str = "KG"
    sort_order:      int = 0


class CreateDNRequest(BaseModel):
    dn_number:      str
    invoice_id:     Optional[str] = None
    customer_id:    str
    warehouse_id:   Optional[str] = None
    delivery_date:  str
    driver_name:    Optional[str] = None
    vehicle_number: Optional[str] = None
    notes:          Optional[str] = None
    lines:          list[DNLineInput]


class UpdateStatusRequest(BaseModel):
    status: str


@router.get("/")
def list_delivery_notes(
    status:     Optional[str] = Query(default=None),
    invoice_id: Optional[str] = Query(default=None),
    limit:      int           = Query(default=50, le=200),
    org_id:     str           = Depends(get_current_org_id),
    supabase                  = Depends(get_supabase),
):
    q = (
        supabase.table("delivery_notes")
        .select("*, customer:customers(name), warehouse:warehouses(name), invoice:invoices(invoice_number)")
        .eq("org_id", org_id)
        .order("created_at", desc=True)
        .limit(limit)
    )
    if status:
        q = q.eq("status", status)
    if invoice_id:
        q = q.eq("invoice_id", invoice_id)
    return q.execute().data or []


@router.post("/", status_code=201)
def create_delivery_note(
    body:    CreateDNRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
    supabase     = Depends(get_supabase),
):
    if not body.lines:
        raise HTTPException(400, "At least one line item is required")

    # Verify customer belongs to org
    cust = supabase.table("customers").select("id").eq("id", body.customer_id).eq("org_id", org_id).single().execute()
    if not cust.data:
        raise HTTPException(404, "Customer not found")

    # Create header
    dn = supabase.table("delivery_notes").insert({
        "org_id":         org_id,
        "dn_number":      body.dn_number,
        "invoice_id":     body.invoice_id or None,
        "customer_id":    body.customer_id,
        "warehouse_id":   body.warehouse_id or None,
        "delivery_date":  body.delivery_date,
        "driver_name":    body.driver_name or None,
        "vehicle_number": body.vehicle_number or None,
        "notes":          body.notes or None,
        "created_by":     user_id,
    }).execute()

    if not dn.data:
        raise HTTPException(500, "Failed to create delivery note")

    dn_id = dn.data[0]["id"]

    # Create lines
    lines_payload = [
        {
            "delivery_note_id": dn_id,
            "org_id":           org_id,
            "invoice_line_id":  l.invoice_line_id or None,
            "product_id":       l.product_id,
            "batch_id":         l.batch_id or None,
            "description":      l.description,
            "quantity":         l.quantity,
            "unit_of_measure":  l.unit_of_measure,
            "sort_order":       l.sort_order,
        }
        for l in body.lines
    ]
    supabase.table("delivery_note_lines").insert(lines_payload).execute()

    return dn.data[0]


@router.get("/{dn_id}")
def get_delivery_note(
    dn_id:   str,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    dn = (
        supabase.table("delivery_notes")
        .select("*, customer:customers(name, phone, email, address, city, postcode, state), warehouse:warehouses(name)")
        .eq("id", dn_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not dn.data:
        raise HTTPException(404, "Delivery note not found")

    lines = (
        supabase.table("delivery_note_lines")
        .select("*, product:products(name, sku, unit_of_measure)")
        .eq("delivery_note_id", dn_id)
        .order("sort_order")
        .execute()
    )
    return {**dn.data, "lines": lines.data or []}


@router.patch("/{dn_id}/status")
def update_status(
    dn_id:   str,
    body:    UpdateStatusRequest,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    current = (
        supabase.table("delivery_notes")
        .select("status")
        .eq("id", dn_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not current.data:
        raise HTTPException(404, "Delivery note not found")

    current_status = current.data["status"]
    if body.status not in ALLOWED_TRANSITIONS.get(current_status, set()):
        raise HTTPException(400, f"Cannot transition from '{current_status}' to '{body.status}'")

    result = (
        supabase.table("delivery_notes")
        .update({"status": body.status})
        .eq("id", dn_id)
        .eq("org_id", org_id)
        .execute()
    )
    return result.data[0]


@router.delete("/{dn_id}", status_code=204)
def delete_delivery_note(
    dn_id:   str,
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    current = (
        supabase.table("delivery_notes")
        .select("status")
        .eq("id", dn_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not current.data:
        raise HTTPException(404, "Delivery note not found")
    if current.data["status"] != "draft":
        raise HTTPException(409, "Only draft delivery notes can be deleted")

    supabase.table("delivery_notes").delete().eq("id", dn_id).eq("org_id", org_id).execute()
    return None
