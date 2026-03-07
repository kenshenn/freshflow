"""
FreshFlow — Supplier Payments Router

GET    /api/supplier-payments/            List payments (filter by supplier_id optional)
POST   /api/supplier-payments/            Record a new supplier payment
GET    /api/supplier-payments/ap-aging    AP aging: outstanding PO amounts by age bucket

Route ordering: ap-aging MUST be defined before any /{id} routes to avoid FastAPI
treating 'ap-aging' as an ID param. This router has no /{id} route so ordering is safe.
"""

import logging
from typing import Optional
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


class CreateSupplierPaymentRequest(BaseModel):
    supplier_id:      str
    po_id:            Optional[str] = None
    amount:           float
    payment_date:     str
    payment_method:   str = "bank_transfer"
    reference_number: Optional[str] = None
    notes:            Optional[str] = None


@router.get("/")
def list_supplier_payments(
    supplier_id: Optional[str] = None,
    org_id: str = Depends(get_current_org_id),
):
    supabase = get_supabase()
    q = (
        supabase.table("supplier_payments")
        .select("*, supplier:suppliers(name), po:purchase_orders(po_number)")
        .eq("org_id", org_id)
        .order("payment_date", desc=True)
    )
    if supplier_id:
        q = q.eq("supplier_id", supplier_id)
    res = q.execute()
    return res.data or []


@router.post("/")
def create_supplier_payment(
    body: CreateSupplierPaymentRequest,
    org_id: str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    supabase = get_supabase()
    payload = {
        "org_id":           org_id,
        "supplier_id":      body.supplier_id,
        "po_id":            body.po_id,
        "amount":           body.amount,
        "payment_date":     body.payment_date,
        "payment_method":   body.payment_method,
        "reference_number": body.reference_number,
        "notes":            body.notes,
        "created_by":       user_id,
    }
    res = supabase.table("supplier_payments").insert(payload).execute()
    return res.data[0] if res.data else {}


@router.get("/ap-aging")
def get_ap_aging(org_id: str = Depends(get_current_org_id)):
    """Returns outstanding PO amounts grouped by supplier and aging bucket."""
    supabase = get_supabase()

    # Fetch received/partial POs with supplier info
    pos_res = (
        supabase.table("purchase_orders")
        .select("id, po_number, order_date, expected_date, total_amount, supplier_id, supplier:suppliers(id, name, payment_terms_days)")
        .eq("org_id", org_id)
        .in_("status", ["received", "partial"])
        .order("order_date", desc=False)
        .execute()
    )
    pos = pos_res.data or []

    if not pos:
        return []

    po_ids = [p["id"] for p in pos]

    # Fetch payments grouped by po_id
    pays_res = (
        supabase.table("supplier_payments")
        .select("po_id, amount")
        .eq("org_id", org_id)
        .in_("po_id", po_ids)
        .execute()
    )
    paid_by_po: dict[str, float] = {}
    for p in pays_res.data or []:
        if p["po_id"]:
            paid_by_po[p["po_id"]] = paid_by_po.get(p["po_id"], 0) + float(p["amount"])

    today = datetime.now(timezone.utc).date()
    result = []

    for po in pos:
        paid = paid_by_po.get(po["id"], 0.0)
        outstanding = max(0.0, float(po["total_amount"] or 0) - paid)
        if outstanding < 0.01:
            continue

        supplier = po.get("supplier") or {}
        terms = supplier.get("payment_terms_days") or 30
        order_date_str = po["order_date"]
        # order_date may be a date string "YYYY-MM-DD" or ISO with time
        order_date = datetime.fromisoformat(order_date_str.split("T")[0]).date()
        due_date = order_date + timedelta(days=int(terms))
        days_overdue = (today - due_date).days

        bucket = (
            "current" if days_overdue <= 0 else
            "1-30"    if days_overdue <= 30 else
            "31-60"   if days_overdue <= 60 else
            "61-90"   if days_overdue <= 90 else
            "90+"
        )

        result.append({
            "po_id":         po["id"],
            "po_number":     po["po_number"],
            "supplier_id":   po["supplier_id"],
            "supplier_name": supplier.get("name", ""),
            "order_date":    po["order_date"],
            "due_date":      due_date.isoformat(),
            "total_amount":  float(po["total_amount"] or 0),
            "paid":          paid,
            "outstanding":   round(outstanding, 2),
            "days_overdue":  days_overdue,
            "bucket":        bucket,
        })

    return sorted(result, key=lambda r: r["days_overdue"], reverse=True)
