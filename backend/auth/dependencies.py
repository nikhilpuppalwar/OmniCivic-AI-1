"""
OmniCivic AI -- FastAPI Auth Dependencies
current_user, require_roles, optional_user
"""

import os
import logging
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Header, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from auth.service import decode_access_token, get_user_by_id
from auth.permissions import Role

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)

AUTH_MODE = os.getenv("AUTH_MODE", "enforced").lower()


def _auth_off() -> bool:
    """AUTH_MODE=off is only allowed in development."""
    app_env = os.getenv("APP_ENV", "development").lower()
    if AUTH_MODE == "off" and app_env == "production":
        raise RuntimeError("AUTH_MODE=off is not allowed in production.")
    return AUTH_MODE == "off"


async def _resolve_user_from_token(
    credentials: Optional[HTTPAuthorizationCredentials],
) -> Optional[dict]:
    """Decode token, reload user from DB, verify active + token_version."""
    if credentials is None:
        return None
    token = credentials.credentials
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
        )

    user_id = payload.get("sub")
    tv_claim = payload.get("tv", -1)

    user = await get_user_by_id(user_id)
    if user is None or not user.get("is_active", False):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
        )

    # Token version check — invalidates tokens after password/role change
    if user.get("token_version", 0) != tv_claim:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session invalidated. Please log in again.",
        )

    return user


async def optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> Optional[dict]:
    """Returns the user if a valid token is present, else None (guest)."""
    if _auth_off():
        return {"id": "dev-bypass", "role": "ADMIN", "name": "Dev Bypass", "email": "dev@local"}
    return await _resolve_user_from_token(credentials)


async def current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict:
    """Requires a valid token. Returns the user dict."""
    if _auth_off():
        return {"id": "dev-bypass", "role": "ADMIN", "name": "Dev Bypass", "email": "dev@local"}
    user = await _resolve_user_from_token(credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user


def require_roles(*roles: Role):
    """
    Dependency factory: requires auth + one of the given roles.
    Usage: Depends(require_roles(Role.OFFICER, Role.ADMIN))
    """
    role_set = {r.value for r in roles}

    async def _dep(
        credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    ) -> dict:
        if _auth_off():
            return {"id": "dev-bypass", "role": "ADMIN", "name": "Dev Bypass", "email": "dev@local"}
        user = await _resolve_user_from_token(credentials)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
            )
        if user.get("role") not in role_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You don't have permission to perform this action.",
            )
        return user

    return _dep


def require_admin():
    return require_roles(Role.ADMIN)


def require_real_admin():
    """Requires a real (non-demo) ADMIN account. Rejects read-only demo admin with 403."""
    async def _dep(
        credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    ) -> dict:
        if _auth_off():
            return {"id": "dev-bypass", "role": "ADMIN", "name": "Dev Bypass", "email": "dev@local", "is_demo": False}
        user = await _resolve_user_from_token(credentials)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
            )
        if user.get("role") != Role.ADMIN.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You don't have permission to perform this action.",
            )
        if str(user.get("email", "")).endswith("@omnicivic.demo") or user.get("is_demo"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Read-only demo account: administrative mutations are disabled.",
            )
        return user

    return _dep


def require_officer():
    return require_roles(Role.OFFICER, Role.ADMIN)


def require_field_or_above():
    return require_roles(Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN)
