"""
FreshFlow — Purchase Orders Router

GET    /api/purchase-orders              List POs (with filters)
GET    /api/purchase-orders/{id}         Single PO with line items + received batches
POST   /api/purchase-orders              Create PO with line items
PATCH  /api/purchase-orders/{id}/status  Update PO status
POST   /api/purchase-orders/{id}/receive Receive goods → creates stock batches
"""

import logging
from collections import defaultdict
from datetime import datetime, date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.dependencies.auth import get_current_org_id, get_current_user_id
from app.services.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ───────────────────────────────────────────────────────────

class POLineInput(BaseModel):
    product_id:  str
    ordered_qty: float
    unit_cost:   Optional[float] = None
    sort_order:  int = 0


class CreatePORequest(BaseModel):
    po_number:     str
    supplier_id:   str
    warehouse_id:  Optional[str] = None
    order_date:    str
    expected_date: Optional[str] = None
    notes:         Optional[str] = None
    lines:         list[POLineInput]


class UpdateStatusRequest(BaseModel):
    status: str


class ReceiveLineInput(BaseModel):
    po_line_id:   str
    received_qty: float
    unit_cost:    Optional[float] = None
    expiry_date:  Optional[str] = None
    batch_number: str
    notes:        Optional[str] = None


class ReceiveGoodsRequest(BaseModel):
    received_date: str
    warehouse_id:  Optional[str] = None  # overrides PO's warehouse_id if provided
    lines: list[ReceiveLineInput]


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/")
def list_purchase_orders(
    status:      Optional[str] = Query(default=None),
    supplier_id: Optional[str] = Query(default=None),
    limit:       int            = Query(default=50, le=200),
    offset:      int            = Query(default=0),
    org_id:      str            = Depends(get_current_org_id),
):
    supabase = get_supabase()
    query = (
        supabase.table("purchase_orders")
        .select("*, supplier:suppliers(name), warehouse:warehouses(name)")
        .eq("org_id", org_id)
        .order("created_at", desc=True)
        .limit(limit)
        .offset(offset)
    )
    if status:      query = query.eq("status", status)
    if supplier_id: query = query.eq("supplier_id", supplier_id)

    result = query.execute()
    return {"purchase_orders": result.data or [], "count": len(result.data or [])}


class FromSuggestionsRequest(BaseModel):
    suggestions: list[dict]  # [{product_id, product_name, suggested_qty | recommended_order_qty}]


@router.post("/from-suggestions", status_code=201)
def create_pos_from_suggestions(
    body:    FromSuggestionsRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """Auto-create draft POs from AI Restock Planner suggestions, grouped by supplier."""
    supabase = get_supabase()

    if not body.suggestions:
        raise HTTPException(status_code=400, detail="No suggestions provided")

    # Get default warehouse (first active one for this org)
    wh_res = (
        supabase.table("warehouses")
        .select("id")
        .eq("org_id", org_id)
        .eq("is_active", True)
        .limit(1)
        .execute()
    )
    warehouse_id = wh_res.data[0]["id"] if wh_res.data else None

    # For each product, find its most recent batch's supplier_id
    supplier_map: dict[str, list] = {}   # supplier_id → list of {product_id, product_name, qty}
    skipped: list[dict] = []

    for s in body.suggestions:
        product_id   = s.get("product_id")
        qty          = float(s.get("suggested_qty") or s.get("recommended_order_qty") or 0)
        product_name = s.get("product_name", "Unknown")

        if not product_id or qty <= 0:
            skipped.append({"product_name": product_name, "reason": "No quantity"})
            continue

        batch_res = (
            supabase.table("stock_batches")
            .select("supplier_id")
            .eq("product_id", product_id)
            .eq("org_id", org_id)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )

        supplier_id = None
        if batch_res.data:
            supplier_id = batch_res.data[0].get("supplier_id")

        if not supplier_id:
            skipped.append({"product_name": product_name, "reason": "No known supplier"})
            continue

        supplier_map.setdefault(supplier_id, []).append({
            "product_id":   product_id,
            "product_name": product_name,
            "qty":          qty,
        })

    if not supplier_map:
        return {"created_pos": 0, "po_ids": [], "skipped": skipped}

    # Fetch supplier names for PO numbering
    supplier_ids = list(supplier_map.keys())
    sup_res = (
        supabase.table("suppliers")
        .select("id, name")
        .in_("id", supplier_ids)
        .execute()
    )
    supplier_names = {s["id"]: s["name"] for s in (sup_res.data or [])}

    today_str  = date.today().strftime("%Y%m%d")
    created_pos = 0
    po_ids: list[str] = []

    for n, (supplier_id, items) in enumerate(supplier_map.items(), start=1):
        sup_prefix = supplier_names.get(supplier_id, "SUP")[:3].upper()
        po_number  = f"AI-{today_str}-{sup_prefix}-{n}"

        po_result = (
            supabase.table("purchase_orders")
            .insert({
                "org_id":       org_id,
                "po_number":    po_number,
                "supplier_id":  supplier_id,
                "warehouse_id": warehouse_id,
                "order_date":   date.today().isoformat(),
                "notes":        "Auto-generated from AI Restock Planner",
                "total_amount": 0,
                "status":       "draft",
                "created_by":   user_id,
            })
            .execute()
        )
        if not po_result.data:
            logger.error("Failed to insert PO for supplier %s", supplier_id)
            continue

        po_id = po_result.data[0]["id"]

        line_rows = [
            {
                "po_id":        po_id,
                "org_id":       org_id,
                "product_id":   item["product_id"],
                "ordered_qty":  item["qty"],
                "received_qty": 0.0,
                "unit_cost":    None,
                "line_total":   0.0,
                "sort_order":   idx,
            }
            for idx, item in enumerate(items)
        ]
        if line_rows:
            supabase.table("po_line_items").insert(line_rows).execute()

        po_ids.append(po_id)
        created_pos += 1

    return {"created_pos": created_pos, "po_ids": po_ids, "skipped": skipped}


@router.get("/analytics")
def get_po_analytics(org_id: str = Depends(get_current_org_id)):
    """Per-supplier fill rate, average lead time, and performance score."""
    supabase = get_supabase()

    # Fetch all partially or fully received POs
    pos_res = (
        supabase.table("purchase_orders")
        .select("id, supplier_id, order_date, updated_at, status")
        .eq("org_id", org_id)
        .in_("status", ["received", "partial"])
        .execute()
    )
    pos = pos_res.data or []

    if not pos:
        return []

    po_ids = [p["id"] for p in pos]

    # Fetch line item qty totals
    lines_res = (
        supabase.table("po_line_items")
        .select("po_id, ordered_qty, received_qty")
        .in_("po_id", po_ids)
        .eq("org_id", org_id)
        .execute()
    )
    lines = lines_res.data or []

    # Supplier names
    supplier_ids = list({p["supplier_id"] for p in pos if p.get("supplier_id")})
    sup_res = (
        supabase.table("suppliers")
        .select("id, name")
        .in_("id", supplier_ids)
        .execute()
    )
    supplier_names = {s["id"]: s["name"] for s in (sup_res.data or [])}

    # Lines indexed by po_id
    lines_by_po: dict[str, list] = defaultdict(list)
    for line in lines:
        lines_by_po[line["po_id"]].append(line)

    # Aggregate per supplier
    stats: dict[str, dict] = defaultdict(lambda: {
        "total_ordered":     0.0,
        "total_received":    0.0,
        "lead_days_sum":     0.0,
        "received_po_count": 0,
        "total_po_count":    0,
    })

    for po in pos:
        sup_id = po.get("supplier_id")
        if not sup_id:
            continue

        po_lines = lines_by_po.get(po["id"], [])
        ord_qty  = sum(float(l.get("ordered_qty")  or 0) for l in po_lines)
        rec_qty  = sum(float(l.get("received_qty") or 0) for l in po_lines)

        stats[sup_id]["total_ordered"]  += ord_qty
        stats[sup_id]["total_received"] += rec_qty
        stats[sup_id]["total_po_count"] += 1

        # Only count lead time for fully received POs
        if po["status"] == "received" and po.get("order_date") and po.get("updated_at"):
            try:
                order_d   = date.fromisoformat(str(po["order_date"])[:10])
                updated_d = date.fromisoformat(str(po["updated_at"])[:10])
                lead_days = (updated_d - order_d).days
                if lead_days >= 0:
                    stats[sup_id]["lead_days_sum"]     += lead_days
                    stats[sup_id]["received_po_count"] += 1
            except Exception:
                pass

    result = []
    for sup_id, s in stats.items():
        fill_rate = (s["total_received"] / s["total_ordered"] * 100) if s["total_ordered"] > 0 else 0
        avg_lead  = (
            s["lead_days_sum"] / s["received_po_count"]
            if s["received_po_count"] > 0 else None
        )
        lead_score  = max(0.0, 100 - (avg_lead or 0) * 3)
        perf_score  = round(fill_rate * 0.6 + lead_score * 0.4, 1)

        result.append({
            "supplier_id":       sup_id,
            "supplier_name":     supplier_names.get(sup_id, "Unknown"),
            "total_po_count":    s["total_po_count"],
            "fill_rate_pct":     round(fill_rate, 1),
            "avg_lead_days":     round(avg_lead, 1) if avg_lead is not None else None,
            "performance_score": perf_score,
        })

    result.sort(key=lambda x: x["performance_score"], reverse=True)
    return result


@router.get("/supplier-comparison")
def get_supplier_comparison(
    product_id: Optional[str] = Query(default=None),
    org_id:     str           = Depends(get_current_org_id),
):
    """
    Returns per-supplier comparison data: avg/min cost from stock_batches,
    fill rate + lead time from received/partial POs.
    If product_id is given, only suppliers that have shipped that product are included.
    Sorted: highest performance_score first, nulls last.
    """
    supabase = get_supabase()

    # 1. Fetch all active suppliers for this org
    sup_res = (
        supabase.table("suppliers")
        .select("id, name, phone")
        .eq("org_id", org_id)
        .eq("is_active", True)
        .execute()
    )
    all_suppliers = {s["id"]: s for s in (sup_res.data or [])}

    if not all_suppliers:
        return []

    # 2. Fetch stock_batches (optionally filtered by product_id) → cost + recency stats
    batch_query = (
        supabase.table("stock_batches")
        .select("supplier_id, unit_cost, stocking_date")
        .eq("org_id", org_id)
        .in_("supplier_id", list(all_suppliers.keys()))
    )
    if product_id:
        batch_query = batch_query.eq("product_id", product_id)

    batch_res  = batch_query.execute()
    batches    = batch_res.data or []

    # Group batches by supplier
    batch_stats: dict[str, dict] = {}
    for b in batches:
        sid = b.get("supplier_id")
        if not sid:
            continue
        entry = batch_stats.setdefault(sid, {
            "costs":           [],
            "last_batch_date": None,
            "batch_count":     0,
        })
        entry["batch_count"] += 1
        if b.get("unit_cost") is not None:
            entry["costs"].append(float(b["unit_cost"]))
        bd = b.get("stocking_date")
        if bd and (entry["last_batch_date"] is None or bd > entry["last_batch_date"]):
            entry["last_batch_date"] = bd

    # If product_id filter is set, only include suppliers with batch history
    if product_id:
        supplier_ids_to_include = set(batch_stats.keys())
    else:
        supplier_ids_to_include = set(all_suppliers.keys())

    if not supplier_ids_to_include:
        return []

    # 3. Fetch received/partial POs for performance stats
    pos_res = (
        supabase.table("purchase_orders")
        .select("id, supplier_id, order_date, updated_at, status")
        .eq("org_id", org_id)
        .in_("status", ["received", "partial"])
        .in_("supplier_id", list(supplier_ids_to_include))
        .execute()
    )
    pos = pos_res.data or []

    po_perf: dict[str, dict] = {}
    if pos:
        po_ids    = [p["id"] for p in pos]
        lines_res = (
            supabase.table("po_line_items")
            .select("po_id, ordered_qty, received_qty")
            .in_("po_id", po_ids)
            .eq("org_id", org_id)
            .execute()
        )
        lines_by_po: dict[str, list] = defaultdict(list)
        for ln in (lines_res.data or []):
            lines_by_po[ln["po_id"]].append(ln)

        raw: dict[str, dict] = defaultdict(lambda: {
            "total_ordered":     0.0,
            "total_received":    0.0,
            "lead_days_sum":     0.0,
            "received_po_count": 0,
        })

        for po in pos:
            sid = po.get("supplier_id")
            if not sid:
                continue
            po_lines = lines_by_po.get(po["id"], [])
            ord_qty  = sum(float(l.get("ordered_qty")  or 0) for l in po_lines)
            rec_qty  = sum(float(l.get("received_qty") or 0) for l in po_lines)
            raw[sid]["total_ordered"]  += ord_qty
            raw[sid]["total_received"] += rec_qty

            if po["status"] == "received" and po.get("order_date") and po.get("updated_at"):
                try:
                    order_d   = date.fromisoformat(str(po["order_date"])[:10])
                    updated_d = date.fromisoformat(str(po["updated_at"])[:10])
                    lead_days = (updated_d - order_d).days
                    if lead_days >= 0:
                        raw[sid]["lead_days_sum"]     += lead_days
                        raw[sid]["received_po_count"] += 1
                except Exception:
                    pass

        for sid, s in raw.items():
            fill_rate = (s["total_received"] / s["total_ordered"] * 100) if s["total_ordered"] > 0 else 0
            avg_lead  = (
                s["lead_days_sum"] / s["received_po_count"]
                if s["received_po_count"] > 0 else None
            )
            lead_score = max(0.0, 100 - (avg_lead or 0) * 3)
            perf_score = round(fill_rate * 0.6 + lead_score * 0.4, 1)
            po_perf[sid] = {
                "fill_rate_pct":     round(fill_rate, 1),
                "avg_lead_days":     round(avg_lead, 1) if avg_lead is not None else None,
                "performance_score": perf_score,
            }

    # 4. Build result rows
    result = []
    for sid in supplier_ids_to_include:
        sup  = all_suppliers.get(sid)
        if not sup:
            continue
        bs   = batch_stats.get(sid, {})
        perf = po_perf.get(sid, {})

        costs        = bs.get("costs", [])
        avg_unit_cost = round(sum(costs) / len(costs), 4) if costs else None
        min_unit_cost = round(min(costs), 4) if costs else None

        result.append({
            "supplier_id":       sid,
            "supplier_name":     sup.get("name", "Unknown"),
            "supplier_phone":    sup.get("phone"),
            "avg_unit_cost":     avg_unit_cost,
            "min_unit_cost":     min_unit_cost,
            "last_batch_date":   bs.get("last_batch_date"),
            "batch_count":       bs.get("batch_count", 0),
            "fill_rate_pct":     perf.get("fill_rate_pct", 0.0),
            "avg_lead_days":     perf.get("avg_lead_days"),
            "performance_score": perf.get("performance_score"),
        })

    # Sort: highest score first, None last
    result.sort(key=lambda x: (x["performance_score"] is None, -(x["performance_score"] or 0)))
    return result


@router.get("/{po_id}")
def get_purchase_order(po_id: str, org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()
    po = (
        supabase.table("purchase_orders")
        .select("*, supplier:suppliers(*), warehouse:warehouses(name, type)")
        .eq("id", po_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not po.data:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    lines = (
        supabase.table("po_line_items")
        .select("*, product:products(name, sku, unit_of_measure)")
        .eq("po_id", po_id)
        .eq("org_id", org_id)
        .order("sort_order")
        .execute()
    )

    batches = (
        supabase.table("stock_batches")
        .select("id, batch_number, product_id, initial_qty, current_qty, stocking_date, expiry_date, status, po_line_id")
        .eq("po_id", po_id)
        .eq("org_id", org_id)
        .execute()
    )

    result = po.data
    result["lines"]   = lines.data or []
    result["batches"] = batches.data or []
    return result


@router.post("/", status_code=201)
def create_purchase_order(
    body:    CreatePORequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    supabase = get_supabase()

    # Compute total amount from lines
    total_amount = sum(
        (line.ordered_qty * (line.unit_cost or 0)) for line in body.lines
    )

    try:
        po_result = (
            supabase.table("purchase_orders")
            .insert({
                "org_id":        org_id,
                "po_number":     body.po_number,
                "supplier_id":   body.supplier_id,
                "warehouse_id":  body.warehouse_id or None,
                "order_date":    body.order_date,
                "expected_date": body.expected_date or None,
                "notes":         body.notes or None,
                "total_amount":  total_amount,
                "status":        "draft",
                "created_by":    user_id,
            })
            .execute()
        )
    except Exception:
        logger.exception("Failed to create purchase order")
        raise HTTPException(status_code=500, detail="Failed to create purchase order")

    if not po_result.data:
        raise HTTPException(status_code=500, detail="Purchase order creation failed")

    po_id = po_result.data[0]["id"]

    # Insert line items
    line_rows = [
        {
            "po_id":       po_id,
            "org_id":      org_id,
            "product_id":  line.product_id,
            "ordered_qty": float(line.ordered_qty),
            "received_qty": 0.0,
            "unit_cost":   float(line.unit_cost) if line.unit_cost else None,
            "line_total":  float(line.ordered_qty) * float(line.unit_cost or 0),
            "sort_order":  line.sort_order,
        }
        for line in body.lines
    ]
    if line_rows:
        supabase.table("po_line_items").insert(line_rows).execute()

    return {"id": po_id, "po_number": body.po_number, "status": "draft"}


@router.patch("/{po_id}/status")
def update_po_status(
    po_id: str,
    body:  UpdateStatusRequest,
    org_id: str = Depends(get_current_org_id),
):
    ALLOWED = {"draft", "sent", "partial", "received", "cancelled"}
    if body.status not in ALLOWED:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Allowed: {', '.join(sorted(ALLOWED))}",
        )

    supabase = get_supabase()
    result = (
        supabase.table("purchase_orders")
        .update({"status": body.status})
        .eq("id", po_id)
        .eq("org_id", org_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    return {"id": po_id, "status": body.status}


@router.post("/{po_id}/receive")
def receive_goods(
    po_id:   str,
    body:    ReceiveGoodsRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """
    Receive goods against a PO: creates stock batches + IN inventory logs,
    updates po_line_items.received_qty, transitions PO to partial/received.
    """
    supabase = get_supabase()

    # Verify PO
    po_result = (
        supabase.table("purchase_orders")
        .select("id, po_number, supplier_id, warehouse_id, status")
        .eq("id", po_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    if not po_result.data:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    po = po_result.data
    if po["status"] in ("received", "cancelled"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot receive goods for a {po['status']} purchase order",
        )

    # Request-level warehouse_id overrides the PO's default; PO's is the fallback
    effective_warehouse_id = body.warehouse_id or po["warehouse_id"]

    created_batch_ids = []

    for line_input in body.lines:
        if line_input.received_qty <= 0:
            continue

        # Verify line belongs to this PO
        line_result = (
            supabase.table("po_line_items")
            .select("id, product_id, ordered_qty, received_qty, unit_cost")
            .eq("id", line_input.po_line_id)
            .eq("po_id", po_id)
            .eq("org_id", org_id)
            .single()
            .execute()
        )
        if not line_result.data:
            raise HTTPException(
                status_code=404,
                detail=f"PO line {line_input.po_line_id} not found on this order",
            )
        line = line_result.data
        unit_cost = line_input.unit_cost if line_input.unit_cost is not None else line.get("unit_cost")

        # Create stock batch
        batch_result = (
            supabase.table("stock_batches")
            .insert({
                "batch_number":  line_input.batch_number,
                "product_id":    line["product_id"],
                "supplier_id":   po["supplier_id"],
                "warehouse_id":  effective_warehouse_id,
                "initial_qty":   float(line_input.received_qty),
                "current_qty":   float(line_input.received_qty),
                "unit_cost":     float(unit_cost) if unit_cost is not None else None,
                "stocking_date": body.received_date,
                "expiry_date":   line_input.expiry_date or None,
                "notes":         line_input.notes or f"Received — PO {po['po_number']}",
                "status":        "active",
                "org_id":        org_id,
                "created_by":    user_id,
                "po_id":         po_id,
                "po_line_id":    line_input.po_line_id,
            })
            .execute()
        )
        if not batch_result.data:
            raise HTTPException(status_code=500, detail="Failed to create stock batch")

        batch_id = batch_result.data[0]["id"]
        created_batch_ids.append(batch_id)

        # Inventory log: IN
        # Note: inventory_logs has no org_id column — isolation is via batch_id → stock_batches → org_id
        supabase.table("inventory_logs").insert({
            "batch_id":       batch_id,
            "log_type":       "IN",
            "qty_change":     float(line_input.received_qty),
            "reason":         f"PO {po['po_number']} — received",
            "reference_id":   po_id,
            "reference_type": "purchase_order",
            "user_id":        user_id,
        }).execute()

        # Update received_qty on po_line
        new_received = float(line.get("received_qty") or 0) + float(line_input.received_qty)
        supabase.table("po_line_items").update(
            {"received_qty": new_received}
        ).eq("id", line_input.po_line_id).execute()

    # Determine new PO status
    all_lines = (
        supabase.table("po_line_items")
        .select("ordered_qty, received_qty")
        .eq("po_id", po_id)
        .execute()
        .data or []
    )
    fully_received = all(
        float(l.get("received_qty") or 0) >= float(l["ordered_qty"])
        for l in all_lines
    )
    new_status = "received" if fully_received else "partial"
    supabase.table("purchase_orders").update({"status": new_status}).eq("id", po_id).execute()

    return {
        "status":          new_status,
        "batches_created": created_batch_ids,
        "count":           len(created_batch_ids),
    }
