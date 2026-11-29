"""
OmniCivic AI -- Auth Service
Password hashing, JWT issuance & validation, user CRUD.
"""

import os
import uuid
import secrets
import hashlib
import hmac
import time
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional

import jwt
from passlib.context import CryptContext

from db import get_db

logger = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────

IST = timezone(timedelta(hours=5, minutes=30))


def _now_ist() -> str:
    return datetime.now(IST).isoformat()


def _get_jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET", "")
    app_env = os.getenv("APP_ENV", "development").lower()
    if app_env == "production":
        if not secret or len(secret) < 32:
            raise RuntimeError(
                "FATAL: JWT_SECRET must be set to at least 32 random bytes in production. "
                "Refusing to start."
            )
    elif not secret:
        # Development fallback with loud warning
        logger.warning(
            "WARNING: JWT_SECRET not set. Using an insecure development default. "
            "Set JWT_SECRET before production deployment."
        )
        secret = "dev-insecure-secret-do-not-use-in-prod-replace-me"
    return secret


ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "60"))

# ── Password hashing ──────────────────────────────────────────────────────────

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Common passwords blocklist (small but effective)
COMMON_PASSWORDS = frozenset({
    "password", "12345678", "password1", "123456789", "qwerty123",
    "iloveyou", "admin123", "letmein1", "welcome1", "monkey123",
    "password8", "1q2w3e4r", "12341234", "passw0rd", "sunshine1",
})


def hash_password(plaintext: str) -> str:
    return pwd_context.hash(plaintext)


def verify_password(plaintext: str, hashed: str) -> bool:
    return pwd_context.verify(plaintext, hashed)


def validate_password_strength(password: str) -> Optional[str]:
    """Returns error message or None if valid."""
    if len(password) < 8:
        return "Password must be at least 8 characters."
    if password.lower() in COMMON_PASSWORDS:
        return "Password is too common. Please choose a stronger password."
    return None


def hash_dummy() -> None:
    """Hash a dummy value to equalize timing when email is unknown."""
    pwd_context.verify("dummy_timing_equalization_value", "$2b$12$placeholder.hash.that.never.matches")


# ── JWT ───────────────────────────────────────────────────────────────────────

ALGORITHM = "HS256"


def create_access_token(user_id: str, role: str, token_version: int) -> str:
    secret = _get_jwt_secret()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": role,
        "jti": str(uuid.uuid4()),
        "tv": token_version,
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, secret, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    """
    Decode and validate a JWT. Raises jwt.PyJWTError on failure.
    Explicitly rejects 'none' algorithm.
    """
    secret = _get_jwt_secret()
    # Reject none algorithm explicitly
    header = jwt.get_unverified_header(token)
    if header.get("alg", "").lower() == "none":
        raise jwt.InvalidAlgorithmError("Algorithm 'none' is not allowed.")
    payload = jwt.decode(
        token,
        secret,
        algorithms=[ALGORITHM],
        options={"require": ["sub", "exp", "iat", "jti", "tv"]},
    )
    return payload


# ── User store (MongoDB) ──────────────────────────────────────────────────────

def users_col():
    return get_db()["users"]


async def create_user(
    email: str,
    name: str,
    password: str,
    role: str = "CITIZEN",
    preferred_language: str = "en",
    is_active: bool = True,
    department: str = "",
    ward: str = "",
) -> dict:
    email = email.lower().strip()
    user_id = str(uuid.uuid4())
    now = _now_ist()
    user = {
        "id": user_id,
        "email": email,
        "name": name,
        "role": role,
        "department": department,
        "ward": ward,
        "password_hash": hash_password(password),
        "is_active": is_active,
        "preferred_language": preferred_language,
        "created_at": now,
        "last_login_at": None,
        "failed_attempts": 0,
        "locked_until": None,
        "token_version": 0,
    }
    await users_col().insert_one(user)
    return _safe_user(user)


async def get_user_by_email(email: str) -> Optional[dict]:
    email = email.lower().strip()
    return await users_col().find_one({"email": email}, {"_id": 0})


async def get_user_by_id(user_id: str) -> Optional[dict]:
    return await users_col().find_one({"id": user_id}, {"_id": 0})


async def update_user(user_id: str, updates: dict) -> None:
    await users_col().update_one({"id": user_id}, {"$set": updates})


async def list_users() -> list:
    docs = await users_col().find({}, {"_id": 0, "password_hash": 0}).to_list(None)
    return docs


def _safe_user(user: dict) -> dict:
    """Strip sensitive fields before returning to callers."""
    safe = {k: v for k, v in user.items() if k not in ("password_hash", "_id")}
    safe["is_demo"] = str(safe.get("email", "")).endswith("@omnicivic.demo")
    return safe


# ── Login / lockout logic ─────────────────────────────────────────────────────

LOCKOUT_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


async def authenticate_user(email: str, password: str) -> tuple[Optional[dict], str]:
    """
    Returns (user_dict, error_message).
    Uses generic messages to prevent account enumeration.
    """
    email = email.lower().strip()
    user = await get_user_by_email(email)

    if user is None:
        # Hash a dummy to equalize timing
        hash_dummy()
        return None, "Invalid email or password."

    # Check lockout
    locked_until = user.get("locked_until")
    if locked_until:
        try:
            lock_time = datetime.fromisoformat(locked_until)
            if datetime.now(timezone.utc) < lock_time.replace(tzinfo=timezone.utc) if lock_time.tzinfo is None else lock_time:
                return None, "Account temporarily locked. Please try again later."
        except Exception:
            pass

    if not verify_password(password, user.get("password_hash", "")):
        # Increment failed attempts
        new_attempts = user.get("failed_attempts", 0) + 1
        updates: dict = {"failed_attempts": new_attempts}
        if new_attempts >= LOCKOUT_ATTEMPTS:
            lock_until = (datetime.now(timezone.utc) + timedelta(minutes=LOCKOUT_MINUTES)).isoformat()
            updates["locked_until"] = lock_until
        await update_user(user["id"], updates)
        return None, "Invalid email or password."

    if not user.get("is_active", True):
        return None, "Invalid email or password."

    # Success — reset counters
    await update_user(user["id"], {
        "failed_attempts": 0,
        "locked_until": None,
        "last_login_at": _now_ist(),
    })
    return _safe_user(user), ""


# ── Bootstrap / seed helpers ──────────────────────────────────────────────────

async def ensure_indexes() -> None:
    """Create unique index on email. Called at startup."""
    await users_col().create_index("email", unique=True)
    await users_col().create_index("id", unique=True)


async def bootstrap_admin() -> None:
    """
    If no admin exists and BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD
    are set, create the admin once. Never hardcodes credentials.
    """
    admin_email = os.getenv("BOOTSTRAP_ADMIN_EMAIL", "")
    admin_password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")
    if not admin_email or not admin_password:
        return

    existing_admin = await users_col().find_one({"role": "ADMIN"})
    if existing_admin:
        return

    logger.info(f"Bootstrapping admin account: {admin_email}")
    try:
        await create_user(
            email=admin_email,
            name="System Administrator",
            password=admin_password,
            role="ADMIN",
        )
        logger.info("Admin account created.")
    except Exception as e:
        if "duplicate" in str(e).lower():
            logger.info("Admin account already exists (duplicate key).")
        else:
            logger.error(f"Failed to create bootstrap admin: {e}")


async def seed_demo_accounts() -> None:
    """
    Seed demo accounts for Citizen, Officer, Field Officer.
    Passwords are randomly generated and never shown — demo login is by button.
    """
    if os.getenv("DEMO_ACCOUNTS_ENABLED", "true").lower() not in ("true", "1", "yes"):
        return

    demo_accounts = [
        {"email": "demo.citizen@omnicivic.demo", "name": "Demo Citizen", "role": "CITIZEN", "department": "", "ward": ""},
        {"email": "demo.field@omnicivic.demo", "name": "Demo Field Officer", "role": "FIELD_OFFICER", "department": "WATER", "ward": "Ward 7 - Andheri East"},
        {"email": "demo.officer@omnicivic.demo", "name": "Demo Officer", "role": "OFFICER", "department": "", "ward": ""},
        {"email": "demo.admin@omnicivic.demo", "name": "Demo Admin", "role": "ADMIN", "department": "", "ward": ""},
    ]

    for account in demo_accounts:
        existing = await get_user_by_email(account["email"])
        if existing:
            # Ensure demo field officer has department/ward even if pre-existing
            if account["department"] and not existing.get("department"):
                await update_user(existing["id"], {"department": account["department"], "ward": account["ward"]})
            continue
        # Random password — never shown or logged
        random_password = secrets.token_urlsafe(32)
        try:
            await create_user(
                email=account["email"],
                name=account["name"],
                password=random_password,
                role=account["role"],
                department=account["department"],
                ward=account["ward"],
            )
            logger.info(f"Demo account seeded: {account['email']} ({account['role']})")
        except Exception as e:
            if "duplicate" in str(e).lower():
                pass
            else:
                logger.error(f"Failed to seed demo account {account['email']}: {e}")


DEMO_ROLE_EMAIL = {
    "citizen": "demo.citizen@omnicivic.demo",
    "field_officer": "demo.field@omnicivic.demo",
    "officer": "demo.officer@omnicivic.demo",
    "admin": "demo.admin@omnicivic.demo",
}
