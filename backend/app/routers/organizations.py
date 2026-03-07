"""
FreshFlow — Organizations Router

POST /api/organizations           Create a new org (onboarding — no existing org required)
GET  /api/organizations/me        Get the caller's org details
PATCH /api/organizations/me       Update org profile (owners/admins only)
GET  /api/organizations/me/members List org members
POST /api/organizations/me/invite  Add a member by user_id (owners only)
DELETE /api/organizations/me/members/{user_id}  Remove a member (owners only)
"""

import logging
import re
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

logger = logging.getLogger(__name__)

from app.services.supabase_client import get_supabase
from app.dependencies.auth import get_current_user_id, get_current_org_id

router = APIRouter()


# ── Pydantic models ───────────────────────────────────────────────────────────

class CreateOrgRequest(BaseModel):
    name:        str
    tin_number:  Optional[str] = None
    brn_ssm:     Optional[str] = None
    sst_reg:     Optional[str] = None
    msic_code:   str = "46310"
    phone:       Optional[str] = None
    email:       Optional[str] = None
    address:     Optional[str] = None
    city:        Optional[str] = None
    postcode:    Optional[str] = None
    state:       Optional[str] = None
    country:     str = "MY"


class UpdateOrgRequest(BaseModel):
    name:        Optional[str] = None
    tin_number:  Optional[str] = None
    brn_ssm:     Optional[str] = None
    sst_reg:     Optional[str] = None
    msic_code:   Optional[str] = None
    phone:       Optional[str] = None
    email:       Optional[str] = None
    address:     Optional[str] = None
    city:        Optional[str] = None
    postcode:    Optional[str] = None
    state:       Optional[str] = None


class InviteMemberRequest(BaseModel):
    user_id: str
    role:    str = "member"  # owner | admin | member


class InviteByEmailRequest(BaseModel):
    email: str
    role:  str = "member"  # admin | member (owners cannot be invited)


class UpdateMemberRoleRequest(BaseModel):
    role: str  # admin | member


# ── Helpers ───────────────────────────────────────────────────────────────────

def _make_slug(name: str) -> str:
    """Turn an org name into a URL-safe slug."""
    slug = name.lower().strip()
    slug = re.sub(r"[^a-z0-9]+", "-", slug)
    slug = slug.strip("-")
    return slug or "org"


def _unique_slug(base: str, supabase) -> str:
    """Append a random suffix if the slug already exists."""
    import random, string
    slug = base
    for _ in range(5):
        result = supabase.table("organizations").select("id").eq("slug", slug).execute()
        if not result.data:
            return slug
        suffix = "".join(random.choices(string.ascii_lowercase + string.digits, k=4))
        slug = f"{base}-{suffix}"
    raise HTTPException(500, "Could not generate a unique slug")


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/")
async def create_organization(
    body:    CreateOrgRequest,
    user_id: str = Depends(get_current_user_id),
):
    """
    Create a new organization and add the calling user as owner.
    Does NOT require an existing org — used during onboarding.
    """
    supabase = get_supabase()

    # Check the user doesn't already own an org
    existing = (
        supabase.table("org_members")
        .select("org_id")
        .eq("user_id", user_id)
        .eq("role", "owner")
        .execute()
    )
    if existing.data:
        raise HTTPException(400, "User is already an owner of an organization")

    slug = _unique_slug(_make_slug(body.name), supabase)

    # Insert org
    org_result = supabase.table("organizations").insert({
        "name":       body.name,
        "slug":       slug,
        "tin_number": body.tin_number,
        "brn_ssm":    body.brn_ssm,
        "sst_reg":    body.sst_reg,
        "msic_code":  body.msic_code,
        "phone":      body.phone,
        "email":      body.email,
        "address":    body.address,
        "city":       body.city,
        "postcode":   body.postcode,
        "state":      body.state,
        "country":    body.country,
    }).execute()

    if not org_result.data:
        raise HTTPException(500, "Failed to create organization")

    org_id = org_result.data[0]["id"]

    # Add caller as owner
    supabase.table("org_members").insert({
        "org_id":  org_id,
        "user_id": user_id,
        "role":    "owner",
    }).execute()

    return org_result.data[0]


@router.get("/me")
async def get_my_org(org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()
    result = (
        supabase.table("organizations")
        .select("*")
        .eq("id", org_id)
        .single()
        .execute()
    )
    if not result.data:
        raise HTTPException(404, "Organization not found")
    return result.data


@router.patch("/me")
async def update_my_org(
    body:    UpdateOrgRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    supabase = get_supabase()

    # Verify caller is owner or admin
    role_check = (
        supabase.table("org_members")
        .select("role")
        .eq("org_id", org_id)
        .eq("user_id", user_id)
        .in_("role", ["owner", "admin"])
        .execute()
    )
    if not role_check.data:
        raise HTTPException(403, "Only owners or admins can update organization settings")

    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(400, "No fields to update")

    result = (
        supabase.table("organizations")
        .update(updates)
        .eq("id", org_id)
        .execute()
    )
    return result.data[0] if result.data else {"ok": True}


@router.get("/me/members")
async def list_members(org_id: str = Depends(get_current_org_id)):
    supabase = get_supabase()
    result = (
        supabase.table("org_members")
        .select("id, user_id, role, joined_at")
        .eq("org_id", org_id)
        .order("joined_at")
        .execute()
    )
    members = result.data or []

    if members:
        user_ids = [m["user_id"] for m in members]
        emails_result = supabase.rpc("get_users_emails", {"p_user_ids": user_ids}).execute()
        email_map = {row["id"]: row["email"] for row in (emails_result.data or [])}
        for m in members:
            m["email"] = email_map.get(m["user_id"])

    return {"members": members}


@router.post("/me/invite")
async def invite_member(
    body:    InviteMemberRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """Add an existing Supabase user to the organization."""
    if body.role not in ("owner", "admin", "member"):
        raise HTTPException(400, "Invalid role")

    supabase = get_supabase()

    # Verify caller is owner
    role_check = (
        supabase.table("org_members")
        .select("role")
        .eq("org_id", org_id)
        .eq("user_id", user_id)
        .eq("role", "owner")
        .execute()
    )
    if not role_check.data:
        raise HTTPException(403, "Only owners can invite members")

    result = supabase.table("org_members").insert({
        "org_id":     org_id,
        "user_id":    body.user_id,
        "role":       body.role,
        "invited_by": user_id,
    }).execute()

    return result.data[0] if result.data else {"ok": True}


@router.post("/me/invite-by-email")
async def invite_by_email(
    body:    InviteByEmailRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """
    Invite an existing FreshFlow user by email address.
    The target account must already exist (signed up via the auth page).
    Only owners can invite; invited role can be 'admin' or 'member'.
    """
    if body.role not in ("admin", "member"):
        raise HTTPException(400, "Role must be 'admin' or 'member'")

    supabase = get_supabase()

    # Verify caller is owner
    role_check = (
        supabase.table("org_members")
        .select("role")
        .eq("org_id", org_id)
        .eq("user_id", user_id)
        .eq("role", "owner")
        .execute()
    )
    if not role_check.data:
        raise HTTPException(403, "Only owners can invite members")

    # Resolve email → user_id via SECURITY DEFINER RPC
    lookup = supabase.rpc("get_user_id_by_email", {"p_email": body.email.strip().lower()}).execute()
    target_user_id = lookup.data
    if not target_user_id:
        raise HTTPException(
            404,
            f"No FreshFlow account found for '{body.email}'. "
            "Ask them to sign up first, then invite them.",
        )

    if target_user_id == user_id:
        raise HTTPException(400, "You cannot invite yourself")

    # Check not already a member
    existing = (
        supabase.table("org_members")
        .select("id")
        .eq("org_id", org_id)
        .eq("user_id", target_user_id)
        .execute()
    )
    if existing.data:
        raise HTTPException(400, f"'{body.email}' is already a member of this organization")

    result = supabase.table("org_members").insert({
        "org_id":     org_id,
        "user_id":    target_user_id,
        "role":       body.role,
        "invited_by": user_id,
    }).execute()

    return {"ok": True, "email": body.email, "role": body.role}


@router.delete("/me/members/{target_user_id}")
async def remove_member(
    target_user_id: str,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    if target_user_id == user_id:
        raise HTTPException(400, "Owners cannot remove themselves")

    supabase = get_supabase()

    # Verify caller is owner
    role_check = (
        supabase.table("org_members")
        .select("role")
        .eq("org_id", org_id)
        .eq("user_id", user_id)
        .eq("role", "owner")
        .execute()
    )
    if not role_check.data:
        raise HTTPException(403, "Only owners can remove members")

    supabase.table("org_members").delete().eq("org_id", org_id).eq("user_id", target_user_id).execute()
    return {"ok": True}


@router.patch("/me/members/{target_user_id}")
async def update_member_role(
    target_user_id: str,
    body:    UpdateMemberRoleRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """Change a member's role. Only owners can do this. Cannot change another owner's role."""
    if body.role not in ("admin", "member"):
        raise HTTPException(400, "Role must be 'admin' or 'member'")

    supabase = get_supabase()

    # Verify caller is owner
    role_check = (
        supabase.table("org_members")
        .select("role")
        .eq("org_id", org_id)
        .eq("user_id", user_id)
        .eq("role", "owner")
        .execute()
    )
    if not role_check.data:
        raise HTTPException(403, "Only owners can change member roles")

    # Cannot demote another owner
    target = (
        supabase.table("org_members")
        .select("role")
        .eq("org_id", org_id)
        .eq("user_id", target_user_id)
        .single()
        .execute()
    )
    if not target.data:
        raise HTTPException(404, "Member not found")
    if target.data["role"] == "owner":
        raise HTTPException(400, "Cannot change an owner's role")

    supabase.table("org_members").update({"role": body.role}) \
        .eq("org_id", org_id).eq("user_id", target_user_id).execute()
    return {"ok": True, "role": body.role}
