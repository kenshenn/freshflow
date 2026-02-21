"""
FreshFlow — Auth Dependencies

FastAPI dependencies for extracting and validating the caller's
Supabase JWT and resolving their organization.
"""

from typing import Annotated
from fastapi import Header, HTTPException
from app.services.supabase_client import get_supabase


async def get_current_user_id(
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """
    Validate the Bearer token and return the Supabase user ID.
    Use this for endpoints that don't require an existing org (e.g. onboarding).
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")

    token = authorization[7:]  # strip "Bearer "
    supabase = get_supabase()

    try:
        user_resp = supabase.auth.get_user(token)
        return user_resp.user.id
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def get_current_org_id(
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """
    Validate the Bearer token and return the caller's org_id.
    Raises 403 if the user has no organization (incomplete onboarding).
    """
    user_id = await get_current_user_id(authorization)
    supabase = get_supabase()

    result = (
        supabase.table("org_members")
        .select("org_id")
        .eq("user_id", user_id)
        .order("joined_at", desc=False)
        .limit(1)
        .execute()
    )

    if not result.data:
        raise HTTPException(
            status_code=403,
            detail="No organization found. Please complete onboarding.",
        )

    return result.data[0]["org_id"]
