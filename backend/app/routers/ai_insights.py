"""
FreshFlow — AI Insights Router (Gemini 1.5 Flash)

POST /api/ai/anomalies      Detect inventory anomalies
POST /api/ai/restock        Generate restock recommendations
POST /api/ai/day-end-report Generate day-end executive summary
GET  /api/ai/insights       Fetch past AI insights
PATCH /api/ai/insights/{id}/action  Mark an insight as actioned
"""

from fastapi import APIRouter, Query, Depends
from app.services.gemini_service import detect_anomalies, generate_restock_insights, generate_day_end_report
from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_org_id

router = APIRouter()


@router.post("/anomalies")
async def anomaly_detection(org_id: str = Depends(get_current_org_id)):
    """Run Gemini anomaly detection on today's inventory logs."""
    anomalies = await detect_anomalies(org_id=org_id)
    return {"count": len(anomalies), "anomalies": anomalies}


@router.post("/restock")
async def restock_insights(org_id: str = Depends(get_current_org_id)):
    """Generate restock recommendations based on current stock levels."""
    insights = await generate_restock_insights(org_id=org_id)
    return {"count": len(insights), "insights": insights}


@router.post("/day-end-report")
async def day_end_report(org_id: str = Depends(get_current_org_id)):
    """Generate the day-end executive summary report."""
    report = await generate_day_end_report(org_id=org_id)
    return {"report": report}


@router.patch("/insights/{insight_id}/action")
def mark_actioned(insight_id: str, org_id: str = Depends(get_current_org_id)):
    """Mark an AI insight as actioned by the user."""
    supabase = get_supabase()
    supabase.table("ai_insights") \
        .update({"is_actioned": True}) \
        .eq("id", insight_id) \
        .eq("org_id", org_id) \
        .execute()
    return {"success": True, "id": insight_id}


@router.get("/insights")
def list_insights(
    insight_type: str | None = Query(default=None),
    limit:        int         = Query(default=20, le=100),
    org_id:       str         = Depends(get_current_org_id),
):
    supabase = get_supabase()
    query = (
        supabase.table("ai_insights")
        .select("*")
        .eq("org_id", org_id)
        .order("created_at", desc=True)
        .limit(limit)
    )
    if insight_type:
        query = query.eq("insight_type", insight_type)
    result = query.execute()
    return {"insights": result.data or []}
