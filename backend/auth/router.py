"""
OmniCivic AI -- Auth Router
POST /auth/signup, /auth/login, /auth/demo-login, GET /auth/me,
POST /auth/logout, /auth/change-password, DELETE /auth/me
GET/POST/PATCH /admin/users
"""

import os
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Depends, status, Request
from pydantic import BaseModel, EmailStr, field_validator

from auth.service import (
    create_user, get_user_by_email, get_user_by_id, update_user, list_users,
    authenticate_user, create_access_token, validate_password_strength,
    hash_password, _safe_user, DEMO_ROLE_EMAIL, _now_ist,
)
from auth.dependencies import current_user, require_roles, require_real_admin
from auth.permissions import Role, compute_capabilities

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])
admin_router = APIRouter(prefix="/admin", tags=["admin"])

DEMO_ACCOUNTS_ENABLED = os.getenv("DEMO_ACCOUNTS_ENABLED", "true").lower() in ("true", "1", "yes")


# ── Request/Response models ───────────────────────────────────────────────────

class SignupRequest(BaseModel):
    email: str
    name: str
    password: str
    preferred_language: str = "en"
    # role field intentionally NOT here — public signup always creates CITIZEN

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.lower().strip()


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.lower().strip()


class DemoLoginRequest(BaseModel):
    role: str  # citizen | officer | field_officer (never admin)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class CreateUserRequest(BaseModel):
    email: str
    name: str
    password: str
    role: str  # Admin-only: can set any role
    preferred_language: str = "en"
    department: str = ""
    ward: str = ""


class PatchUserRequest(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    name: Optional[str] = None
    department: Optional[str] = None
    ward: Optional[str] = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _token_response(user: dict) -> dict:
    token = create_access_token(
        user_id=user["id"],
        role=user["role"],
        token_version=user.get("token_version", 0),
    )
    safe = {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "department": user.get("department", ""),
        "ward": user.get("ward", ""),
        "preferred_language": user.get("preferred_language", "en"),
        "is_demo": str(user.get("email", "")).endswith("@omnicivic.demo"),
    }
    safe["capabilities"] = compute_capabilities(safe)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": safe,
    }


# ── Public auth endpoints ─────────────────────────────────────────────────────

@router.post("/signup", status_code=201)
async def signup(req: SignupRequest):
    """Public signup — always creates CITIZEN role."""
    err = validate_password_strength(req.password)
    if err:
        raise HTTPException(status_code=422, detail=err)

    # Check duplicate email
    existing = await get_user_by_email(req.email)
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = await create_user(
        email=req.email,
        name=req.name,
        password=req.password,
        role="CITIZEN",
        preferred_language=req.preferred_language,
    )
    return _token_response(user)


@router.post("/login")
async def login(req: LoginRequest):
    """Login with email and password."""
    user, error = await authenticate_user(req.email, req.password)
    if user is None:
        raise HTTPException(status_code=401, detail=error or "Invalid email or password.")
    return _token_response(user)


@router.post("/demo-login")
async def demo_login(req: DemoLoginRequest):
    """
    One-click demo login for hackathon evaluation (Citizen, Field Officer, Officer, Admin).
    Controlled by DEMO_ACCOUNTS_ENABLED.
    """
    enabled = os.getenv("DEMO_ACCOUNTS_ENABLED", "true").lower() in ("true", "1", "yes")
    if not enabled:
        raise HTTPException(status_code=403, detail="Demo accounts are not enabled.")

    role_key = req.role.lower().strip()
    email = DEMO_ROLE_EMAIL.get(role_key)
    if not email:
        raise HTTPException(status_code=400, detail=f"Unknown demo role: {role_key}")

    user = await get_user_by_email(email)
    if not user:
        raise HTTPException(
            status_code=503,
            detail="Demo accounts not yet seeded. Please retry in a moment.",
        )

    # Update last login & audit
    await update_user(user["id"], {"last_login_at": _now_ist()})
    try:
        from db import agent_logs_col
        await agent_logs_col().insert_one({
            "timestamp": _now_ist(),
            "agent": "AUTH_SERVICE",
            "message": f"Demo login as {user['role']} ({user['email']}).",
            "decision": "DEMO_LOGIN",
            "evidence_used": [],
            "confidence": 1.0,
            "recommended_action": "None",
        })
    except Exception:
        pass
    return _token_response(user)


# ── Authenticated auth endpoints ──────────────────────────────────────────────

@router.get("/me")
async def get_me(user: dict = Depends(current_user)):
    safe = _safe_user(user)
    safe["capabilities"] = compute_capabilities(safe)
    return safe


@router.post("/logout")
async def logout(user: dict = Depends(current_user)):
    """Client should discard the token. We log the event."""
    logger.info(f"User {user['id']} ({user['email']}) logged out.")
    return {"message": "Logged out successfully."}


@router.post("/change-password")
async def change_password(req: ChangePasswordRequest, user: dict = Depends(current_user)):
    """Change password — invalidates all existing tokens via token_version bump."""
    # Re-fetch from DB for fresh password hash
    fresh_user = await get_user_by_id(user["id"])
    if not fresh_user:
        raise HTTPException(status_code=404, detail="User not found.")

    from auth.service import verify_password
    if not verify_password(req.current_password, fresh_user.get("password_hash", "")):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    err = validate_password_strength(req.new_password)
    if err:
        raise HTTPException(status_code=422, detail=err)

    new_version = fresh_user.get("token_version", 0) + 1
    await update_user(user["id"], {
        "password_hash": hash_password(req.new_password),
        "token_version": new_version,
    })
    return {"message": "Password changed. Please log in again."}


@router.delete("/me")
async def delete_account(user: dict = Depends(current_user)):
    """
    Delete own account. Anonymizes personal data on linked complaints
    but keeps non-personal incident data.
    """
    from db import reports_col
    await reports_col().update_many(
        {"citizen_name": {"$exists": True}, "linked_to_user": user["id"]},
        {"$set": {"citizen_name": "Deleted User", "phone": "", "linked_to_user": None}},
    )
    await update_user(user["id"], {
        "is_active": False,
        "email": f"deleted_{user['id']}@deleted.invalid",
        "name": "Deleted User",
        "password_hash": "",
        "token_version": (user.get("token_version", 0) + 1),
    })
    return {"message": "Account deleted."}


# ── Admin user management ─────────────────────────────────────────────────────

@admin_router.get("/users", dependencies=[Depends(require_roles(Role.ADMIN))])
async def list_all_users():
    return {"users": await list_users()}


@admin_router.post("/users", status_code=201, dependencies=[Depends(require_real_admin())])
async def create_elevated_user(req: CreateUserRequest):
    """Real Admin only: create any role with optional department & ward."""
    allowed_roles = {"CITIZEN", "FIELD_OFFICER", "OFFICER", "ADMIN"}
    if req.role.upper() not in allowed_roles:
        raise HTTPException(status_code=422, detail=f"Invalid role: {req.role}")

    err = validate_password_strength(req.password)
    if err:
        raise HTTPException(status_code=422, detail=err)

    existing = await get_user_by_email(req.email)
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered.")

    user = await create_user(
        email=req.email,
        name=req.name,
        password=req.password,
        role=req.role.upper(),
        preferred_language=req.preferred_language,
        department=req.department,
        ward=req.ward,
    )
    return user


@admin_router.patch("/users/{user_id}", dependencies=[Depends(require_real_admin())])
async def patch_user(
    user_id: str,
    req: PatchUserRequest,
    acting_admin: dict = Depends(require_real_admin()),
):
    """Change role, enable/disable, or rename a user. With safeguards."""
    target = await get_user_by_id(user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    # Admin cannot disable their own account
    if acting_admin["id"] == user_id and req.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot disable your own account.")

    # Last active admin protection
    if target.get("role") == "ADMIN" and req.role and req.role.upper() != "ADMIN":
        from db import get_db
        admin_count = await get_db()["users"].count_documents({"role": "ADMIN", "is_active": True})
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="Cannot demote the last active admin.")

    if target.get("role") == "ADMIN" and req.is_active is False:
        from db import get_db
        admin_count = await get_db()["users"].count_documents({"role": "ADMIN", "is_active": True})
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="Cannot disable the last active admin.")

    updates: dict = {}
    if req.role is not None:
        updates["role"] = req.role.upper()
        # Bump token_version to invalidate existing tokens
        updates["token_version"] = target.get("token_version", 0) + 1
    if req.is_active is not None:
        updates["is_active"] = req.is_active
        if not req.is_active:
            updates["token_version"] = target.get("token_version", 0) + 1
    if req.name is not None:
        updates["name"] = req.name
    if req.department is not None:
        updates["department"] = req.department
    if req.ward is not None:
        updates["ward"] = req.ward

    if updates:
        await update_user(user_id, updates)

    # Audit log
    from db import agent_logs_col
    await agent_logs_col().insert_one({
        "timestamp": _now_ist(),
        "agent": "ADMIN_ACTION",
        "message": f"Admin {acting_admin['email']} patched user {target['email']}: {updates}",
        "decision": "USER_MANAGEMENT",
        "evidence_used": [],
        "confidence": 1.0,
        "recommended_action": "None",
    })

    return {"message": "User updated.", "updates_applied": list(updates.keys())}
