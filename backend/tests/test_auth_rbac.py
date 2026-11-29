"""
Tests for Authentication, JWT validation, RBAC Permission Map, IDOR/PII protection,
and Production-mode safety checks.
"""

import os
import sys
import uuid
import jwt as pyjwt
import pytest
from datetime import datetime, timezone, timedelta
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from auth.permissions import PERMISSIONS, Role, is_allowed
from auth.service import (
    create_access_token,
    decode_access_token,
    validate_password_strength,
    hash_password,
    verify_password,
    ALGORITHM,
    _get_jwt_secret,
)
from main import app


# ── In-memory fake MongoDB collections for isolated unit/API tests ────────────

class _FakeCursor:
    def __init__(self, docs):
        self._docs = docs

    async def to_list(self, _limit):
        return [dict(d) for d in self._docs]


class _FakeCollection:
    def __init__(self, initial=None):
        self.docs = list(initial or [])

    async def create_index(self, *args, **kwargs):
        return None

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                res = dict(doc)
                if projection and projection.get("_id") == 0:
                    res.pop("_id", None)
                return res
        return None

    def find(self, query=None, projection=None):
        query = query or {}
        matched = []
        for doc in self.docs:
            ok = True
            for k, v in query.items():
                if isinstance(v, dict) and "$in" in v:
                    if doc.get(k) not in v["$in"]:
                        ok = False
                        break
                elif doc.get(k) != v:
                    ok = False
                    break
            if ok:
                d = dict(doc)
                if projection and projection.get("_id") == 0:
                    d.pop("_id", None)
                if projection:
                    for pk, pv in projection.items():
                        if pv == 0:
                            d.pop(pk, None)
                matched.append(d)
        return _FakeCursor(matched)

    async def insert_one(self, doc):
        self.docs.append(dict(doc))
        return None

    async def update_one(self, query, update):
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                if "$set" in update:
                    doc.update(update["$set"])
                return None
        return None

    async def update_many(self, query, update):
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items() if not isinstance(v, dict)):
                if "$set" in update:
                    doc.update(update["$set"])
        return None

    async def count_documents(self, query):
        return len(await self.find(query).to_list(None))

    def aggregate(self, _pipeline):
        return _FakeCursor([])


@pytest.fixture
def fake_db(monkeypatch):
    users = _FakeCollection()
    reports = _FakeCollection()
    incidents = _FakeCollection()
    logs = _FakeCollection()

    class _DB:
        def __getitem__(self, name):
            return {
                "users": users,
                "reports": reports,
                "incidents": incidents,
                "agent_logs": logs,
            }.get(name, _FakeCollection())

    db_instance = _DB()
    monkeypatch.setattr("db.get_db", lambda: db_instance)
    monkeypatch.setattr("auth.service.get_db", lambda: db_instance)
    monkeypatch.setattr("main.reports_col", lambda: reports)
    monkeypatch.setattr("main.incidents_col", lambda: incidents)
    monkeypatch.setattr("main.agent_logs_col", lambda: logs)
    monkeypatch.setattr("scripts.seed_data.generate_seed_data", AsyncMock(return_value=None))

    # Seed 4 users (Citizen, Field Officer, Officer, Admin)
    for role, uid, email, name in [
        ("CITIZEN", "u-cit-1", "cit1@test.local", "Citizen One"),
        ("CITIZEN", "u-cit-2", "cit2@test.local", "Citizen Two"),
        ("FIELD_OFFICER", "u-fld-1", "field1@test.local", "Field One"),
        ("OFFICER", "u-off-1", "officer1@test.local", "Officer One"),
        ("ADMIN", "u-adm-1", "admin1@test.local", "Admin One"),
    ]:
        users.docs.append({
            "id": uid,
            "email": email,
            "name": name,
            "role": role,
            "password_hash": hash_password("StrongPass123!"),
            "is_active": True,
            "preferred_language": "en",
            "created_at": "2026-11-29T10:00:00+05:30",
            "last_login_at": None,
            "failed_attempts": 0,
            "locked_until": None,
            "token_version": 0,
        })

    # Seed a report & an incident
    reports.docs.append({
        "report_id": "CIV-2026-1001",
        "tracking_token": "secret-track-tok-1001",
        "linked_to_user": "u-cit-1",
        "citizen_name": "Priya Patel",
        "phone": "+91-98200-99999",
        "description": "Pipe burst",
        "location": {"latitude": 19.119, "longitude": 72.847, "address": "Chakala", "ward": "Ward 7"},
        "status": "SUBMITTED",
    })
    incidents.docs.append({
        "incident_id": "INC-2026-001",
        "status": "UNDER_REVIEW",
        "classification": "HIGH_CONFIDENCE_CONNECTED",
        "assigned_to": "u-fld-1",
        "cluster": {"radius_m": 180, "center_lat": 19.119, "center_lon": 72.847, "report_count": 2},
        "impact_score": {"score": 88, "priority": "CRITICAL"},
        "response_plan": {"steps": [{"step_number": 1, "department": "WATER", "action": "Fix pipe"}], "approved": False},
        "resolution": {"before_photo": "leak_01.jpg", "after_photo": "resolved_leak_correct.jpg"},
    })

    return {"users": users, "reports": reports, "incidents": incidents, "logs": logs}


@pytest.fixture
def client(fake_db):
    return TestClient(app)


# ── 1. Unit tests: Password & JWT ─────────────────────────────────────────────

def test_password_strength():
    assert validate_password_strength("short") is not None
    assert validate_password_strength("password") is not None
    assert validate_password_strength("ValidPass99!") is None


def test_jwt_rejects_alg_none():
    header_b64 = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0"
    payload_b64 = "eyJzdWIiOiJ1LWFkbS0xIiwidHYiOjB9"
    forged = f"{header_b64}.{payload_b64}."
    with pytest.raises(pyjwt.PyJWTError):
        decode_access_token(forged)


def test_jwt_rejects_expired_and_tampered():
    secret = _get_jwt_secret()
    expired = pyjwt.encode(
        {
            "sub": "u-adm-1",
            "tv": 0,
            "iat": datetime.now(timezone.utc) - timedelta(hours=2),
            "exp": datetime.now(timezone.utc) - timedelta(hours=1),
            "jti": str(uuid.uuid4()),
        },
        secret,
        algorithm=ALGORITHM,
    )
    with pytest.raises(pyjwt.ExpiredSignatureError):
        decode_access_token(expired)

    valid = create_access_token("u-adm-1", "ADMIN", 0)
    tampered = valid[:-4] + "XXXX"
    with pytest.raises(pyjwt.PyJWTError):
        decode_access_token(tampered)


# ── 2. Auth API tests ─────────────────────────────────────────────────────────

def test_signup_forces_citizen_role_and_blocks_duplicates(client):
    resp = client.post("/auth/signup", json={
        "email": "NewUser@Example.com",
        "name": "New User",
        "password": "StrongPassword123!",
        "role": "ADMIN",  # must be ignored!
    })
    assert resp.status_code == 201
    data = resp.json()
    assert data["user"]["role"] == "CITIZEN"
    assert data["user"]["email"] == "newuser@example.com"

    # Duplicate email
    dup = client.post("/auth/signup", json={
        "email": "newuser@example.com",
        "name": "Dup",
        "password": "StrongPassword123!",
    })
    assert dup.status_code == 409

    # Weak password
    weak = client.post("/auth/signup", json={
        "email": "weak@example.com",
        "name": "Weak",
        "password": "password",
    })
    assert weak.status_code == 422


def test_login_lockout_and_generic_error(client):
    for _ in range(5):
        r = client.post("/auth/login", json={"email": "cit1@test.local", "password": "WrongPassword!"})
        assert r.status_code == 401
        assert "Invalid email or password" in r.json()["detail"]

    # 6th attempt even with correct password is locked
    locked = client.post("/auth/login", json={"email": "cit1@test.local", "password": "StrongPass123!"})
    assert locked.status_code == 401
    assert "locked" in locked.json()["detail"].lower()


def test_token_invalidated_after_password_or_role_change(client, fake_db):
    tok = create_access_token("u-cit-1", "CITIZEN", 0)
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 200

    # Change password -> bumps token_version
    res = client.post(
        "/auth/change-password",
        json={"current_password": "StrongPass123!", "new_password": "NewStrongPass999!"},
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert res.status_code == 200

    # Old token now rejected
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


def test_disabled_user_rejected(client, fake_db):
    tok = create_access_token("u-cit-2", "CITIZEN", 0)
    adm_tok = create_access_token("u-adm-1", "ADMIN", 0)

    # Admin disables cit2
    r = client.patch(
        "/admin/users/u-cit-2",
        json={"is_active": False},
        headers={"Authorization": f"Bearer {adm_tok}"},
    )
    assert r.status_code == 200
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


def test_last_admin_protection_and_self_disable_blocked(client):
    adm_tok = create_access_token("u-adm-1", "ADMIN", 0)

    # Cannot disable self
    r1 = client.patch("/admin/users/u-adm-1", json={"is_active": False}, headers={"Authorization": f"Bearer {adm_tok}"})
    assert r1.status_code == 400

    # Cannot demote last active admin
    r2 = client.patch("/admin/users/u-adm-1", json={"role": "OFFICER"}, headers={"Authorization": f"Bearer {adm_tok}"})
    assert r2.status_code == 400


def test_demo_login_respects_flag_and_unknown_role(client, monkeypatch):
    bad = client.post("/auth/demo-login", json={"role": "superadmin"})
    assert bad.status_code == 400

    monkeypatch.setenv("DEMO_ACCOUNTS_ENABLED", "false")
    off = client.post("/auth/demo-login", json={"role": "officer"})
    assert off.status_code == 403


# ── 3. Table-driven RBAC test from PERMISSIONS ────────────────────────────────

@pytest.mark.parametrize("method,path,action_key", [
    ("GET", "/reports", "GET /reports"),
    ("GET", "/incidents", "GET /incidents"),
    ("GET", "/incidents/INC-2026-001", "GET /incidents/{incident_id}"),
    ("POST", "/incidents/INC-2026-001/approve-plan", "POST /incidents/{incident_id}/approve-plan"),
    ("POST", "/incidents/INC-2026-001/advance-demo-time", "POST /incidents/{incident_id}/advance-demo-time"),
    ("POST", "/dev/reset-demo", "POST /dev/reset-demo"),
    ("GET", "/agent-logs", "GET /agent-logs"),
    ("GET", "/admin/users", "GET /admin/users"),
    ("GET", "/users/field-officers", "GET /users/field-officers"),
    ("GET", "/api/settings", "GET /api/settings"),
])
def test_table_driven_rbac(client, method, path, action_key):
    role_tokens = {
        Role.GUEST: None,
        Role.CITIZEN: create_access_token("u-cit-1", "CITIZEN", 0),
        Role.FIELD_OFFICER: create_access_token("u-fld-1", "FIELD_OFFICER", 0),
        Role.OFFICER: create_access_token("u-off-1", "OFFICER", 0),
        Role.ADMIN: create_access_token("u-adm-1", "ADMIN", 0),
    }

    for role, tok in role_tokens.items():
        headers = {"Authorization": f"Bearer {tok}"} if tok else {}
        kwargs = {"json": {"hours": 72}} if "advance-demo-time" in path else {}
        resp = client.request(method, path, headers=headers, **kwargs)

        if role == Role.GUEST and not is_allowed(action_key, Role.GUEST):
            assert resp.status_code == 401, f"{action_key} as GUEST should be 401, got {resp.status_code}"
        elif not is_allowed(action_key, role):
            assert resp.status_code == 403, f"{action_key} as {role} should be 403, got {resp.status_code}"
        else:
            assert resp.status_code not in (401, 403), f"{action_key} as {role} should be allowed, got {resp.status_code}"


def test_every_route_in_permission_map():
    """Every FastAPI route must appear in PERMISSIONS (or FastAPI built-in docs/static)."""
    ignore_paths = {"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc", "/uploads"}
    missing = []
    for route in app.routes:
        path = getattr(route, "path", None)
        methods = getattr(route, "methods", None)
        if not path or not methods or path in ignore_paths or path.startswith("/uploads"):
            continue
        for m in methods:
            if m in ("HEAD", "OPTIONS"):
                continue
            key = f"{m} {path}"
            if key not in PERMISSIONS:
                missing.append(key)
    assert not missing, f"Routes missing from PERMISSIONS map: {missing}"


# ── 4. IDOR & PII protection tests ───────────────────────────────────────────

def test_idor_tracking_token_and_pii_stripping(client):
    # Guest without token -> 404
    assert client.get("/reports/CIV-2026-1001").status_code == 404
    # Guest with wrong token -> 404
    assert client.get("/reports/CIV-2026-1001?token=wrong-token").status_code == 404

    # Citizen B cannot read Citizen A's report
    cit2_tok = create_access_token("u-cit-2", "CITIZEN", 0)
    assert client.get("/reports/CIV-2026-1001", headers={"Authorization": f"Bearer {cit2_tok}"}).status_code == 404

    # Guest with valid tracking token -> 200, NO PII
    ok_guest = client.get("/reports/CIV-2026-1001?token=secret-track-tok-1001")
    assert ok_guest.status_code == 200
    assert "citizen_name" not in ok_guest.json()
    assert "phone" not in ok_guest.json()

    # Field officer gets reduced fields on /incidents (no connected_reports/citizen PII)
    fld_tok = create_access_token("u-fld-1", "FIELD_OFFICER", 0)
    inc_resp = client.get("/incidents", headers={"Authorization": f"Bearer {fld_tok}"})
    assert inc_resp.status_code == 200
    assert len(inc_resp.json()["incidents"]) == 1
    assert "perception_results" not in inc_resp.json()["incidents"][0]


def test_approved_by_uses_authenticated_user(client, fake_db):
    off_tok = create_access_token("u-off-1", "OFFICER", 0)
    resp = client.post(
        "/incidents/INC-2026-001/approve-plan",
        json={"assigned_to": "u-fld-1"},
        headers={"Authorization": f"Bearer {off_tok}"},
    )
    assert resp.status_code == 200
    assert resp.json()["approved_by"] == "Officer One"
    assert resp.json()["assigned_to"] == "u-fld-1"


# ── 5. Production-mode safety checks ─────────────────────────────────────────

def test_production_refuses_weak_jwt_secret(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET", "too-short")
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        _get_jwt_secret()
