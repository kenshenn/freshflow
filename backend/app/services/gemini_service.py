"""
FreshFlow — Gemini 1.5 Flash AI Service

Provides three intelligent capabilities:
1. Anomaly detection  — flags unusual stock movements
2. Restock insights   — recommends purchase quantities per product
3. Day-end report     — generates an executive summary in BM/EN
"""

from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime, timedelta
from typing import Any

from google import genai

from app.config import settings
from app.services.supabase_client import get_supabase
from app.services.fefo import get_expiry_alerts

# google-genai v1.x: client-based API (no global configure)
_client = genai.Client(api_key=settings.gemini_api_key)

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────

def _save_insight(
    insight_type: str,
    ai_response: str,
    prompt: str,
    severity: str = "info",
    product_id: str | None = None,
    batch_id:   str | None = None,
    org_id:     str | None = None,
) -> dict[str, Any]:
    supabase = get_supabase()
    row = {
        "insight_type":       insight_type,
        "ai_response":        ai_response,
        "prompt_used":        prompt,
        "severity":           severity,
        "related_product_id": product_id,
        "related_batch_id":   batch_id,
        "org_id":             org_id,
    }
    result = supabase.table("ai_insights").insert(row).execute()
    return result.data[0] if result.data else row


# ─────────────────────────────────────────────────────────────────
# 1. Anomaly Detection
# ─────────────────────────────────────────────────────────────────

async def detect_anomalies(org_id: str) -> list[dict[str, Any]]:
    """
    Analyse today's inventory_logs for unusual patterns.
    Flags: large single OUT movements, negative qty without OUT log,
           back-to-back ADJUST entries.
    """
    supabase = get_supabase()
    today    = date.today().isoformat()

    logs_result = (
        supabase.table("inventory_logs")
        .select("*, batch:stock_batches(batch_number, product:products(name, sku))")
        .eq("org_id", org_id)
        .gte("created_at", f"{today}T00:00:00Z")
        .order("created_at", desc=False)
        .execute()
    )
    logs = logs_result.data or []
    if not logs:
        return []

    logs_summary = json.dumps(logs, default=str, indent=2)

    prompt = f"""You are a warehouse audit AI for a Malaysian fresh produce wholesale company.

Analyse these inventory movement logs from today ({today}) and identify anomalies.
Look for:
- Unusually large OUT quantities compared to typical batch sizes
- Multiple consecutive ADJUST entries on the same batch
- WASTE entries without a corresponding reason
- Any movement that might indicate data entry errors or theft

Inventory logs (JSON):
{logs_summary}

Respond with a JSON array of objects:
[
  {{
    "severity": "warning" | "critical" | "info",
    "batch_id": "uuid or null",
    "description": "Short description of the anomaly",
    "recommendation": "What the manager should do"
  }}
]

If no anomalies found, return an empty array: []
Only respond with valid JSON, no markdown.
"""

    response   = await _client.aio.models.generate_content(model=settings.gemini_model, contents=prompt)
    raw_text   = response.text.strip()

    try:
        anomalies = json.loads(raw_text)
    except json.JSONDecodeError:
        anomalies = []

    for a in anomalies:
        severity = a.get("severity", "info")
        _save_insight(
            insight_type="anomaly",
            ai_response  = json.dumps(a),
            prompt       = prompt,
            severity     = severity,
            batch_id     = a.get("batch_id"),
            org_id       = org_id,
        )

    return anomalies


# ─────────────────────────────────────────────────────────────────
# 2. Restock Insights
# ─────────────────────────────────────────────────────────────────

async def generate_restock_insights(org_id: str) -> list[dict[str, Any]]:
    """
    Recommend restock quantities for products below min_stock_alert
    or predicted to run out within 3 days given recent sales velocity.
    """
    supabase = get_supabase()

    inventory = supabase.table("inventory_summary").select("*").eq("org_id", org_id).execute().data or []
    alerts    = get_expiry_alerts(org_id=org_id, days_ahead=7)

    prompt = f"""You are an inventory planning AI for a Malaysian fresh produce wholesaler.

Current inventory summary:
{json.dumps(inventory, default=str, indent=2)}

Batches expiring within 7 days (use these to infer demand urgency):
{json.dumps(alerts, default=str, indent=2)}

For products where total_qty is below min_stock_alert OR where more than
30% of stock expires within 3 days, recommend a restock action.

Respond with a JSON array:
[
  {{
    "product_id": "uuid",
    "product_name": "string",
    "current_qty": number,
    "recommended_order_qty": number,
    "urgency": "high" | "medium" | "low",
    "reasoning": "Brief explanation in English (max 2 sentences)"
  }}
]

Only respond with valid JSON, no markdown.
"""

    response = await _client.aio.models.generate_content(model=settings.gemini_model, contents=prompt)
    try:
        insights = json.loads(response.text.strip())
    except json.JSONDecodeError:
        insights = []

    for ins in insights:
        _save_insight(
            insight_type="restock",
            ai_response  = json.dumps(ins),
            prompt       = prompt,
            severity     = "warning" if ins.get("urgency") == "high" else "info",
            product_id   = ins.get("product_id"),
            org_id       = org_id,
        )

    return insights


# ─────────────────────────────────────────────────────────────────
# 3. Day-End Report
# ─────────────────────────────────────────────────────────────────

async def generate_day_end_report(org_id: str) -> str:
    """
    Generate a concise executive day-end report in English and Malay.
    Includes: revenue, top products, spoilage risk, compliance status.
    """
    supabase = get_supabase()
    today    = date.today().isoformat()

    invoices_today = (
        supabase.table("invoices")
        .select("invoice_number, total_incl_tax, lhdn_status, status, customer:customers(name)")
        .eq("org_id", org_id)
        .eq("invoice_date", today)
        .execute().data or []
    )

    logs_today = (
        supabase.table("inventory_logs")
        .select("log_type, qty_change, batch:stock_batches(product:products(name))")
        .eq("org_id", org_id)
        .gte("created_at", f"{today}T00:00:00Z")
        .execute().data or []
    )

    expiring = get_expiry_alerts(org_id=org_id, days_ahead=3)

    total_revenue    = sum(float(i.get("total_incl_tax", 0)) for i in invoices_today)
    lhdn_validated   = sum(1 for i in invoices_today if i.get("lhdn_status") == "validated")
    total_out        = sum(abs(float(l["qty_change"])) for l in logs_today if l["log_type"] == "OUT")

    now_str = datetime.now().strftime("%d %B %Y, %I:%M %p")

    prompt = f"""You are the AI reporting engine for FreshFlow IMS, a Malaysian fresh produce wholesale system.

Today's date: {today}
Report generated: {now_str}

Summary data:
- Total invoices today: {len(invoices_today)}
- Total revenue: MYR {total_revenue:,.2f}
- LHDN validated invoices: {lhdn_validated}/{len(invoices_today)}
- Total stock sold (OUT movements): {total_out:.2f} units/KG
- Batches expiring within 3 days: {len(expiring)}

Invoices: {json.dumps(invoices_today, default=str)}
Expiring batches: {json.dumps(expiring, default=str)}

Write a concise executive day-end report (150-200 words) covering:
1. Revenue & sales performance
2. LHDN MyInvois compliance status
3. Spoilage risk alert (if any)
4. Top recommendation for tomorrow

Write in professional English. End with a one-sentence Bahasa Malaysia summary.
Do NOT use markdown headers or bullet points — write in paragraphs.
"""

    response = await _client.aio.models.generate_content(model=settings.gemini_model, contents=prompt)
    report   = response.text.strip()

    _save_insight(
        insight_type="day_end_report",
        ai_response  = report,
        prompt       = prompt,
        severity     = "info",
        org_id       = org_id,
    )

    return report


# ─────────────────────────────────────────────────────────────────
# 4. AI Smart Pricing Suggestion
# ─────────────────────────────────────────────────────────────────

async def suggest_price(org_id: str, product_id: str, batch_id: str | None) -> dict[str, Any]:
    """
    Suggest an optimal selling price for a product/batch, considering
    expiry urgency, recent sales velocity, and unit cost.
    """
    supabase = get_supabase()

    # Fetch product
    product_res = (
        supabase.table("products")
        .select("name, standard_price, unit_cost")
        .eq("id", product_id)
        .eq("org_id", org_id)
        .single()
        .execute()
    )
    product = product_res.data
    if not product:
        return {"suggested_price": 0, "reasoning": "Product not found", "confidence": "low"}

    # Fetch batch (if provided)
    batch = None
    if batch_id:
        batch_res = (
            supabase.table("stock_batches")
            .select("expiry_date, current_qty, unit_cost")
            .eq("id", batch_id)
            .eq("org_id", org_id)
            .single()
            .execute()
        )
        batch = batch_res.data

    # Recent sales for this product (last 14 days)
    fourteen_days_ago = (date.today() - timedelta(days=14)).isoformat()
    recent_res = (
        supabase.table("invoice_line_items")
        .select("unit_price, quantity")
        .eq("product_id", product_id)
        .eq("org_id", org_id)
        .gte("created_at", fourteen_days_ago)
        .execute()
    )
    recent = recent_res.data or []
    avg_price  = sum(r["unit_price"] for r in recent) / len(recent) if recent else None
    total_sold = sum(r["quantity"] for r in recent)

    # Days until expiry
    days_left = None
    if batch and batch.get("expiry_date"):
        days_left = (date.fromisoformat(batch["expiry_date"]) - date.today()).days

    unit_cost = batch.get("unit_cost") if batch else product.get("unit_cost")

    prompt = f"""You are a pricing advisor for a Malaysian fresh produce wholesaler.

Product: {product['name']}
Standard price: RM {product['standard_price']}/unit
Unit cost: RM {unit_cost if unit_cost else 'unknown'}
{f"Days until expiry: {days_left}" if days_left is not None else "No expiry date"}
{f"Recent avg sale price (14d): RM {avg_price:.2f}" if avg_price else "No recent sales data"}
{f"Units sold in last 14 days: {total_sold:.2f}" if recent else ""}

Suggest an optimal selling price in MYR. Consider:
- Urgency to sell if expiry is near (aggressive discount if ≤3 days)
- Competitor pricing signals from recent sales
- Maintaining margin above unit cost if possible

Respond ONLY with valid JSON, no markdown:
{{"suggested_price": <number>, "reasoning": "<1 sentence>", "confidence": "high|medium|low"}}"""

    try:
        response = await _client.aio.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
        )
        text = response.text.strip()
        m    = re.search(r'\{.*\}', text, re.DOTALL)
        if m:
            return json.loads(m.group())
    except Exception:
        logger.exception("suggest_price Gemini call failed")

    return {
        "suggested_price": float(product["standard_price"]),
        "reasoning":       "Using standard price as fallback.",
        "confidence":      "low",
    }


# ─────────────────────────────────────────────────────────────────
# 5. Margin Summary (MarginLens)
# ─────────────────────────────────────────────────────────────────

async def generate_margin_summary(org_id: str, supabase) -> str:
    """Natural language profit insight for the org's top products + spoilage."""
    products = (
        supabase.table("product_margin_view")
        .select("product_name,total_revenue,gross_profit,margin_pct")
        .eq("org_id", org_id)
        .order("gross_profit", desc=True)
        .limit(10)
        .execute()
        .data or []
    )
    spoilage = (
        supabase.table("spoilage_cost_view")
        .select("product_name,total_spoilage_cost,total_wasted_qty")
        .eq("org_id", org_id)
        .order("total_spoilage_cost", desc=True)
        .limit(5)
        .execute()
        .data or []
    )

    if not products:
        return "No invoice data available yet to analyse margins."

    products_str = "\n".join(
        f"- {p['product_name']}: Revenue RM{float(p['total_revenue']):.2f}, "
        f"Gross Profit RM{float(p['gross_profit']):.2f}, Margin {p['margin_pct']}%"
        for p in products
    )
    spoilage_str = (
        "\n".join(
            f"- {s['product_name']}: RM{float(s['total_spoilage_cost']):.2f} wasted "
            f"({s['total_wasted_qty']} units)"
            for s in spoilage
        )
        if spoilage
        else "No spoilage recorded."
    )

    prompt = f"""You are a profit analyst for a Malaysian fresh produce wholesaler.

Top products by gross profit:
{products_str}

Spoilage costs:
{spoilage_str}

In 3-4 concise sentences, identify:
1. The highest-margin and lowest-margin products and why margins may differ
2. Whether spoilage is materially impacting profitability
3. One actionable recommendation to improve overall margin

Be specific with numbers. Plain English only — no headers, no bullet points."""

    response = await _client.aio.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
    )
    return response.text.strip()


# ─────────────────────────────────────────────────────────────────
# 6. AI Purchase Suggestions (uses PO history + sales velocity)
# ─────────────────────────────────────────────────────────────────

async def generate_purchase_suggestion(org_id: str) -> dict[str, Any]:
    """
    Suggest what to order and how much, based on:
    - Current stock levels
    - Sales velocity (last 30 days)
    - PO history: fill rates and lead times
    - Spoilage risk (expiry alerts)
    Returns a structured dict with suggestions list and a narrative summary.
    """
    supabase   = get_supabase()
    today      = date.today()
    thirty_ago = (today - timedelta(days=30)).isoformat()

    # 1. Current stock
    stock = (
        supabase.table("inventory_summary")
        .select("product_id,name,total_qty,min_stock_alert,unit_of_measure")
        .eq("org_id", org_id)
        .execute()
        .data or []
    )
    if not stock:
        return {"suggestions": [], "summary": "No stock data available yet."}

    # 2. Sales velocity — total sold per product last 30 days
    sales_rows = (
        supabase.table("invoice_line_items")
        .select("product_id,quantity")
        .eq("org_id", org_id)
        .gte("created_at", thirty_ago)
        .execute()
        .data or []
    )
    sales_map: dict[str, float] = {}
    for row in sales_rows:
        pid = row["product_id"]
        sales_map[pid] = sales_map.get(pid, 0) + float(row["quantity"])

    # 3. PO history — fill rates and average cost per product last 30 days
    po_lines = (
        supabase.table("po_line_items")
        .select("product_id,ordered_qty,received_qty,unit_cost,created_at")
        .eq("org_id", org_id)
        .gte("created_at", thirty_ago)
        .execute()
        .data or []
    )
    po_fill: dict[str, list[float]] = {}   # product_id → list of fill rates
    po_cost: dict[str, list[float]] = {}   # product_id → list of unit costs
    for row in po_lines:
        pid      = row["product_id"]
        ordered  = float(row["ordered_qty"] or 0)
        received = float(row["received_qty"] or 0)
        if ordered > 0:
            po_fill.setdefault(pid, []).append(received / ordered)
        if row["unit_cost"]:
            po_cost.setdefault(pid, []).append(float(row["unit_cost"]))

    # 4. Expiry alerts
    alerts = await get_expiry_alerts(org_id=org_id)
    expiry_set = {a.get("product_id") for a in alerts if a.get("freshness_status") in ("critical", "warning")}

    # Build prompt context
    stock_lines = []
    for s in stock:
        pid         = s["product_id"]
        qty         = float(s.get("total_qty", 0))
        min_alert   = float(s.get("min_stock_alert", 0))
        sold_30d    = sales_map.get(pid, 0)
        weekly_rate = round(sold_30d / 4, 2) if sold_30d else 0
        days_cover  = round(qty / (sold_30d / 30), 1) if sold_30d else None
        fill_rate   = round(sum(po_fill.get(pid, [1.0])) / len(po_fill.get(pid, [1.0])) * 100, 1)
        avg_cost    = round(sum(po_cost.get(pid, [])) / len(po_cost.get(pid, [])), 4) if po_cost.get(pid) else None
        has_expiry  = pid in expiry_set

        stock_lines.append(
            f"- {s['name']} ({s['unit_of_measure']}): stock={qty}, "
            f"min_alert={min_alert}, sold_30d={sold_30d}, weekly_rate={weekly_rate}, "
            f"days_cover={'N/A' if days_cover is None else days_cover}d, "
            f"fill_rate={fill_rate}%, "
            f"avg_cost={'N/A' if avg_cost is None else f'RM{avg_cost}'}"
            + (" [EXPIRY ALERT]" if has_expiry else "")
        )

    prompt = f"""You are a procurement advisor for a Malaysian fresh produce wholesaler.
Today: {today.isoformat()}

Current inventory and demand data:
{chr(10).join(stock_lines)}

Based on this data, suggest a purchase order for tomorrow.
Rules:
1. Only suggest products where: stock < min_alert, OR days_cover < 5, OR has expiry alert
2. Suggest order quantity = 2 weeks of weekly_rate (rounded to nearest whole number)
3. If fill_rate < 80%, increase suggested qty by 25% to account for under-delivery
4. Estimate unit cost from avg_cost if available, else omit it
5. Limit to top 8 most urgent items

Respond ONLY with valid JSON in this exact structure (no explanation outside JSON):
{{
  "suggestions": [
    {{
      "product_name": "string",
      "suggested_qty": number,
      "estimated_unit_cost": number or null,
      "reasoning": "one sentence explaining urgency"
    }}
  ],
  "summary": "2-3 sentence overall procurement narrative for the manager"
}}"""

    response = await _client.aio.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
    )
    raw = response.text.strip()

    # Extract JSON (handle markdown code fences)
    json_match = re.search(r'\{.*\}', raw, re.DOTALL)
    if json_match:
        try:
            parsed = json.loads(json_match.group())
            # Try to enrich suggestions with product_id by matching name
            name_to_id = {s["name"].lower(): s["product_id"] for s in stock}
            for suggestion in parsed.get("suggestions", []):
                pname = suggestion.get("product_name", "").lower()
                suggestion["product_id"] = name_to_id.get(pname)
            return parsed
        except json.JSONDecodeError:
            pass

    return {
        "suggestions": [],
        "summary": raw,
    }


# ─────────────────────────────────────────────────────────────────
# 7. Daily Morning Briefing  (cached 4 hours per org)
# ─────────────────────────────────────────────────────────────────

async def generate_daily_briefing(org_id: str) -> dict[str, str]:
    """
    Returns a 2-sentence 'most important action today' briefing.
    Cached: if an insight of type 'daily_briefing' was generated
    within the last 4 hours, return that instead of calling Gemini.
    """
    supabase   = get_supabase()
    today      = date.today()
    cutoff     = (datetime.utcnow() - timedelta(hours=4)).isoformat()

    # Check cache
    cached = (
        supabase.table("ai_insights")
        .select("ai_response, created_at")
        .eq("org_id", org_id)
        .eq("insight_type", "daily_briefing")
        .gte("created_at", cutoff)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
        .data
    )
    if cached:
        return {"briefing": cached[0]["ai_response"], "cached": True}

    # Gather context
    expiring = (
        supabase.table("stock_batches")
        .select("expiry_date, current_qty, product:products(name)")
        .eq("org_id", org_id)
        .eq("status", "active")
        .not_.is_("expiry_date", "null")
        .lte("expiry_date", (today + timedelta(days=3)).isoformat())
        .order("expiry_date")
        .limit(5)
        .execute()
        .data or []
    )

    overdue_count = (
        supabase.table("invoices")
        .select("id", count="exact")
        .eq("org_id", org_id)
        .eq("status", "overdue")
        .execute()
        .count or 0
    )

    low_stock = (
        supabase.table("inventory_summary")
        .select("name, total_qty, min_stock_alert")
        .eq("org_id", org_id)
        .execute()
        .data or []
    )
    low_stock_names = [
        r["name"] for r in low_stock
        if float(r.get("total_qty") or 0) <= float(r.get("min_stock_alert") or 0)
    ]

    expiring_lines = "\n".join(
        f"- {e['product']['name']}: {e['current_qty']} units expiring {e['expiry_date']}"
        for e in expiring if e.get("product")
    ) or "None"

    prompt = f"""You are an AI operations advisor for a Malaysian fresh produce wholesaler.
Today is {today}.

Context:
- Batches expiring within 3 days: {expiring_lines}
- Overdue invoices: {overdue_count}
- Low-stock products: {', '.join(low_stock_names[:5]) if low_stock_names else 'None'}

In exactly 1-2 sentences, identify the single most important operational action for this business today.
Be specific (name the product or amount if relevant). Plain English. No bullet points. No headers."""

    response = await _client.aio.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
    )
    briefing = response.text.strip()

    _save_insight(
        insight_type="daily_briefing",
        ai_response=briefing,
        prompt=prompt,
        severity="info",
        org_id=org_id,
    )

    return {"briefing": briefing, "cached": False}
