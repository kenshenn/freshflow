"""
FreshFlow — Gemini 1.5 Flash AI Service

Provides three intelligent capabilities:
1. Anomaly detection  — flags unusual stock movements
2. Restock insights   — recommends purchase quantities per product
3. Day-end report     — generates an executive summary in BM/EN
"""

from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any

from google import genai

from app.config import settings
from app.services.supabase_client import get_supabase
from app.services.fefo import get_expiry_alerts

# google-genai v1.x: client-based API (no global configure)
_client = genai.Client(api_key=settings.gemini_api_key)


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
) -> dict[str, Any]:
    supabase = get_supabase()
    row = {
        "insight_type":       insight_type,
        "ai_response":        ai_response,
        "prompt_used":        prompt,
        "severity":           severity,
        "related_product_id": product_id,
        "related_batch_id":   batch_id,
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

    inventory = supabase.table("inventory_summary").select("*").execute().data or []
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
        .eq("invoice_date", today)
        .execute().data or []
    )

    logs_today = (
        supabase.table("inventory_logs")
        .select("log_type, qty_change, batch:stock_batches(product:products(name))")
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
    )

    return report
