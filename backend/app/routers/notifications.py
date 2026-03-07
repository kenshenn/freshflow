"""
FreshFlow — Notifications Router

POST /api/notifications/generate    Upsert notifications for low stock, expiring, overdue
GET  /api/notifications/            Fetch recent notifications (unread first)
GET  /api/notifications/count       Unread count
PATCH /api/notifications/{id}/read  Mark one as read
PATCH /api/notifications/read-all   Mark all as read
"""

import logging
from datetime import date, timedelta
from fastapi import APIRouter, Depends
from app.dependencies.auth import get_current_org_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/generate", status_code=200)
def generate_notifications(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    """
    Generate notifications for:
      1. Low stock (qty <= min_stock_alert)
      2. Expiring batches (<= 3 days to expiry)
      3. Overdue invoices (issued, past due_date)
    Uses ON CONFLICT DO UPDATE to upsert (idempotent, safe to call on every dashboard load).
    """
    notifications = []
    today = date.today().isoformat()
    critical_date = (date.today() + timedelta(days=3)).isoformat()

    # 1. Low stock: query inventory_summary where total_qty <= min_stock_alert
    low_stock = supabase.table("inventory_summary") \
        .select("product_id, name, total_qty, min_stock_alert, unit_of_measure") \
        .eq("org_id", org_id) \
        .gt("min_stock_alert", 0) \
        .execute().data or []

    for row in low_stock:
        if float(row.get("total_qty", 0)) <= float(row.get("min_stock_alert", 0)):
            notifications.append({
                "org_id":     org_id,
                "type":       "low_stock",
                "severity":   "warning",
                "title":      f"Low stock: {row['name']}",
                "message":    f"Only {row['total_qty']} {row['unit_of_measure']} remaining (alert threshold: {row['min_stock_alert']})",
                "link":       "/inventory",
                "related_id": row["product_id"],
                "is_read":    False,
            })

    # 2. Expiring batches (<= 3 days)
    expiring = supabase.table("stock_batches") \
        .select("id, batch_number, product_id, current_qty, expiry_date, product:products(name)") \
        .eq("org_id", org_id) \
        .eq("status", "active") \
        .lte("expiry_date", critical_date) \
        .gte("expiry_date", today) \
        .gt("current_qty", 0) \
        .execute().data or []

    for row in expiring:
        days = (date.fromisoformat(row["expiry_date"]) - date.today()).days
        product_name = (row.get("product") or {}).get("name", "Unknown product")
        notifications.append({
            "org_id":     org_id,
            "type":       "expiring_batch",
            "severity":   "critical" if days <= 1 else "warning",
            "title":      f"Expiring soon: {product_name}",
            "message":    f"Batch {row['batch_number']} expires in {days} day{'s' if days != 1 else ''} ({row['expiry_date']}). {row['current_qty']} units remaining.",
            "link":       "/inventory",
            "related_id": row["id"],
            "is_read":    False,
        })

    # 3. Overdue invoices (issued, past due_date)
    overdue = supabase.table("invoices") \
        .select("id, invoice_number, due_date, total_incl_tax, customer:customers(name)") \
        .eq("org_id", org_id) \
        .in_("status", ["issued", "overdue"]) \
        .lt("due_date", today) \
        .execute().data or []

    for row in overdue:
        customer_name = (row.get("customer") or {}).get("name", "Unknown customer")
        days_overdue = (date.today() - date.fromisoformat(row["due_date"])).days
        notifications.append({
            "org_id":     org_id,
            "type":       "overdue_invoice",
            "severity":   "critical" if days_overdue > 30 else "warning",
            "title":      f"Overdue: {row['invoice_number']}",
            "message":    f"{customer_name} — {days_overdue} day{'s' if days_overdue != 1 else ''} overdue. Amount: RM {float(row['total_incl_tax']):.2f}",
            "link":       f"/invoices/{row['id']}",
            "related_id": row["id"],
            "is_read":    False,
        })

    if notifications:
        try:
            supabase.table("notifications").upsert(
                notifications,
                on_conflict="org_id,type,related_id",
                ignore_duplicates=False,
            ).execute()
        except Exception:
            logger.exception("generate_notifications upsert failed")

    return {"generated": len(notifications)}


@router.get("/count")
def get_unread_count(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    result = supabase.table("notifications") \
        .select("id", count="exact") \
        .eq("org_id", org_id) \
        .eq("is_read", False) \
        .execute()
    return {"count": result.count or 0}


@router.get("/")
def list_notifications(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    result = supabase.table("notifications") \
        .select("*") \
        .eq("org_id", org_id) \
        .order("is_read") \
        .order("created_at", desc=True) \
        .limit(30) \
        .execute()
    return result.data or []


@router.patch("/{notification_id}/read")
def mark_read(
    notification_id: str,
    org_id:          str = Depends(get_current_org_id),
    supabase             = Depends(get_supabase),
):
    supabase.table("notifications") \
        .update({"is_read": True}) \
        .eq("id", notification_id) \
        .eq("org_id", org_id) \
        .execute()
    return {"success": True}


@router.patch("/read-all")
def mark_all_read(
    org_id:  str = Depends(get_current_org_id),
    supabase     = Depends(get_supabase),
):
    supabase.table("notifications") \
        .update({"is_read": True}) \
        .eq("org_id", org_id) \
        .eq("is_read", False) \
        .execute()
    return {"success": True}
