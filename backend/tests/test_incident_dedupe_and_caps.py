"""
Tests for P0-1 (incident join/merge/idempotency/concurrency),
P0-2 (capabilities contract), P0-4 (read-only demo admin & /dev gating).
"""

import asyncio
import os
import sys
import pytest
from unittest.mock import AsyncMock
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app
from auth.permissions import compute_capabilities
from auth.service import create_access_token, hash_password
from agents.orchestrator import run_full_pipeline


class _FakeCursor:
    def __init__(self, docs):
        self._docs = docs

    async def to_list(self, _limit):
        return [dict(d) for d in self._docs]


class _FakeCol:
    def __init__(self, initial=None):
        self.docs = list(initial or [])

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if _match(doc, query):
                d = dict(doc)
                if projection and projection.get("_id") == 0:
                    d.pop("_id", None)
                return d
        return None

    def find(self, query=None, projection=None):
        query = query or {}
        matched = []
        for doc in self.docs:
            if _match(doc, query):
                d = dict(doc)
                if projection and projection.get("_id") == 0:
                    d.pop("_id", None)
                matched.append(d)
        return _FakeCursor(matched)

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def replace_one(self, query, doc, upsert=False):
        for i, existing in enumerate(self.docs):
            if _match(existing, query):
                self.docs[i] = dict(doc)
                return
        if upsert:
            self.docs.append(dict(doc))

    async def update_one(self, query, update):
        for doc in self.docs:
            if _match(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])
                return

    def aggregate(self, _pipeline):
        nums = []
        for d in self.docs:
            rid = d.get("incident_id") or d.get("report_id") or ""
            if "-" in rid:
                try:
                    nums.append(int(rid.split("-")[-1]))
                except ValueError:
                    pass
        if not nums:
            return _FakeCursor([])
        return _FakeCursor([{"_id": None, "max_num": max(nums)}])


def _match(doc, query):
    for k, v in query.items():
        if isinstance(v, dict):
            if "$in" in v and doc.get(k) not in v["$in"]:
                return False
            if "$nin" in v and doc.get(k) in v["$nin"]:
                return False
            if "$ne" in v and doc.get(k) == v["$ne"]:
                return False
        else:
            if doc.get(k) != v:
                return False
    return True


@pytest.fixture
def isolated_pipeline(monkeypatch):
    reports = _FakeCol([
        {
            "report_id": "CIV-2026-1001",
            "timestamp": "2026-07-01T08:30:00+05:30",
            "location": {"latitude": 19.1190, "longitude": 72.8470, "address": "Chakala", "ward": "Ward 7"},
            "description": "Water pipe leak near Chakala",
            "image_filename": "leak_01.jpg",
            "status": "SUBMITTED",
            "linked_incident_id": None,
            "ward": "Ward 7",
        },
        {
            "report_id": "CIV-2026-1002",
            "timestamp": "2026-07-01T09:30:00+05:30",
            "location": {"latitude": 19.1191, "longitude": 72.8471, "address": "Chakala", "ward": "Ward 7"},
            "description": "Road damage from leak",
            "image_filename": "road_damage_01.jpg",
            "status": "SUBMITTED",
            "linked_incident_id": None,
            "ward": "Ward 7",
        },
    ])
    incidents = _FakeCol()
    logs = _FakeCol()

    monkeypatch.setattr("agents.orchestrator.reports_col", lambda: reports)
    monkeypatch.setattr("agents.orchestrator.incidents_col", lambda: incidents)
    monkeypatch.setattr("agents.orchestrator.agent_logs_col", lambda: logs)
    monkeypatch.setattr("agents.clustering.reports_col", lambda: reports)
    monkeypatch.setattr("services.memory_service.memories_col", lambda: _FakeCol())

    async def _stub_reasoning(primary_report, cluster_reports, cluster_type, perception_results):
        return {
            "reasoning_mode": "deterministic_fallback",
            "root_cause": {"hypothesis": "Pipe leak", "confidence": 0.85, "chain": ["WATER_LEAKAGE", "ROAD_DAMAGE"]},
            "impact_score": {"score": 82, "priority": "CRITICAL", "breakdown": {}, "explanation": "Test"},
            "response_plan": {"steps": [{"step_number": 1, "department": "WATER", "department_name": "Water", "action": "Fix", "reason": "Root", "estimated_hours": 4, "depends_on": [], "resources": [], "issues": ["WATER_LEAKAGE"]}]},
            "tools_used": [],
            "tool_traces": [],
            "agent_trace": [],
            "reflection": {"verdict": "approved", "iterations": 1, "checks": []},
            "review_flags": [],
        }

    monkeypatch.setattr("agents.reasoning_agent.run_agentic_reasoning", _stub_reasoning)
    return reports, incidents


@pytest.mark.asyncio
async def test_join_existing_incident_and_idempotency(isolated_pipeline):
    reports, incidents = isolated_pipeline
    r1 = reports.docs[0]
    r2 = reports.docs[1]

    # 1st run creates INC-2026-001
    res1 = await run_full_pipeline(r1)
    assert res1["incident_id"] == "INC-2026-001"
    assert len(incidents.docs) == 1

    # Re-running on r1 or r2 updates INC-2026-001 (does NOT create INC-2026-002!)
    res2 = await run_full_pipeline(r2)
    assert res2["incident_id"] == "INC-2026-001"
    assert len(incidents.docs) == 1
    assert set(incidents.docs[0]["connected_reports"]) == {"CIV-2026-1001", "CIV-2026-1002"}

    # Concurrent runs on the same cluster still yield 1 incident
    await asyncio.gather(run_full_pipeline(r1), run_full_pipeline(r2))
    assert len(incidents.docs) == 1


@pytest.mark.asyncio
async def test_distant_report_creates_separate_incident(isolated_pipeline):
    reports, incidents = isolated_pipeline
    await run_full_pipeline(reports.docs[0])

    # Add 2 reports > 1km away
    r_far1 = {
        "report_id": "CIV-2026-2001",
        "timestamp": "2026-07-01T10:00:00+05:30",
        "location": {"latitude": 19.0540, "longitude": 72.8400, "address": "Bandra", "ward": "Ward 5"},
        "description": "Pothole on Hill Road",
        "image_filename": "pothole_01.jpg",
        "status": "SUBMITTED",
        "linked_incident_id": None,
        "ward": "Ward 5",
    }
    r_far2 = {
        "report_id": "CIV-2026-2002",
        "timestamp": "2026-07-01T11:00:00+05:30",
        "location": {"latitude": 19.0541, "longitude": 72.8401, "address": "Bandra", "ward": "Ward 5"},
        "description": "Road damage on Hill Road",
        "image_filename": "road_damage_01.jpg",
        "status": "SUBMITTED",
        "linked_incident_id": None,
        "ward": "Ward 5",
    }
    reports.docs.extend([r_far1, r_far2])

    res_far = await run_full_pipeline(r_far1)
    assert res_far["incident_id"] == "INC-2026-002"
    assert len(incidents.docs) == 2


def test_capabilities_contract_and_read_only_demo_admin(monkeypatch):
    demo_admin = {"role": "ADMIN", "email": "demo.admin@omnicivic.demo", "is_demo": True}
    real_admin = {"role": "ADMIN", "email": "admin@city.gov", "is_demo": False}
    demo_officer = {"role": "OFFICER", "email": "demo.officer@omnicivic.demo", "is_demo": True}
    field_off = {"role": "FIELD_OFFICER", "email": "demo.field@omnicivic.demo", "is_demo": True}

    c_da = compute_capabilities(demo_admin)
    assert c_da["read_only"] is True
    assert c_da["can_manage_users"] is False
    assert c_da["can_manage_ai_settings"] is False
    assert c_da["can_reset_demo"] is False
    assert c_da["can_advance_time"] is False

    c_ra = compute_capabilities(real_admin)
    assert c_ra["read_only"] is False
    assert c_ra["can_manage_users"] is True
    assert c_ra["can_manage_ai_settings"] is True
    assert c_ra["can_reset_demo"] is True

    c_do = compute_capabilities(demo_officer)
    assert c_do["can_advance_time"] is True
    assert c_do["can_reset_demo"] is False

    c_fo = compute_capabilities(field_off)
    assert c_fo["can_view_all_reports"] is False
    assert c_fo["can_approve_plan"] is False
    assert c_fo["can_submit_resolution"] is True

    # Verify backend rejects Demo Admin mutations with 403
    users_col = _FakeCol([{
        "id": "u-demo-adm",
        "email": "demo.admin@omnicivic.demo",
        "name": "Demo Admin",
        "role": "ADMIN",
        "password_hash": hash_password("x"),
        "is_active": True,
        "token_version": 0,
    }])
    class _DB:
        def __getitem__(self, name):
            return users_col if name == "users" else _FakeCol()

    monkeypatch.setattr("db.get_db", lambda: _DB())
    monkeypatch.setattr("auth.service.get_db", lambda: _DB())
    tok = create_access_token("u-demo-adm", "ADMIN", 0)
    tc = TestClient(app)

    assert tc.get("/admin/users", headers={"Authorization": f"Bearer {tok}"}).status_code == 200
    assert tc.post("/admin/users", json={"email": "a@b.com", "name": "A", "password": "StrongPass123!", "role": "OFFICER"}, headers={"Authorization": f"Bearer {tok}"}).status_code == 403
    assert tc.post("/api/settings/set-active", json={"provider_id": "mock"}, headers={"Authorization": f"Bearer {tok}"}).status_code == 403


def test_dev_endpoints_gated_when_disabled(monkeypatch):
    monkeypatch.setattr("main.ENABLE_DEV_ENDPOINTS", False)
    tc = TestClient(app)
    assert tc.get("/dev/scenarios").status_code == 403
    assert tc.get("/dev/seed-images").status_code == 403
    assert tc.get("/dev/perception-lookup").status_code == 403
