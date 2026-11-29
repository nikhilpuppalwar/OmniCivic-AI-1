"""
Tests for Unified POST /reports, POST /voice/complaints alias,
no-photo perception, location_precision=unknown, and validation.
"""

import os
import sys
import json
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app
from agents.perception import analyze_report


class _FakeCursor:
    def __init__(self, docs):
        self._docs = docs

    async def to_list(self, _limit):
        return [dict(d) for d in self._docs]


class _FakeCol:
    def __init__(self):
        self.docs = []

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    def aggregate(self, _pipeline):
        return _FakeCursor([])


@pytest.fixture
def client(monkeypatch):
    reports = _FakeCol()
    monkeypatch.setattr("services.report_service.reports_col", lambda: reports)
    # Stub pipeline so unit test doesn't require live MongoDB
    async def _fake_pipeline(report):
        return {"incident_id": "INC-2026-999", "stages": {"incident_detection": {"result": {"report_count": 2}}}}
    monkeypatch.setattr("agents.orchestrator.run_full_pipeline", _fake_pipeline)
    return TestClient(app), reports


def test_post_reports_text_only_no_photo(client):
    tc, reports = client
    resp = tc.post("/reports", data={
        "description": "Pipe leaking near Chakala signal",
        "latitude": "19.119",
        "longitude": "72.847",
        "location_name": "Chakala Junction",
        "location_precision": "approximate",
        "source": "text",
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body["citizen_report_id"].startswith("MA-2026-")
    assert body["tracking_token"]
    assert body["clustered"] is True
    assert reports.docs[-1]["image_filename"] == ""
    assert reports.docs[-1]["citizen_name"] == ""


def test_post_reports_voice_transcript_no_photo(client):
    tc, reports = client
    resp = tc.post("/reports", data={
        "transcript": "Chakala signal ke paas pipe se paani beh raha hai",
        "interpretation": json.dumps({"issue_type": "WATER_LEAKAGE"}),
        "latitude": "19.119",
        "longitude": "72.847",
        "location_precision": "approximate",
        "source": "voice",
        "stt_engine": "Sample voice note",
    })
    assert resp.status_code == 200
    assert reports.docs[-1]["source"] == "voice"
    assert reports.docs[-1]["stt_engine"] == "Sample voice note"


def test_post_reports_legacy_photo_shape(client):
    tc, reports = client
    resp = tc.post("/reports", data={
        "description": "Water gushing onto road",
        "latitude": "19.119",
        "longitude": "72.847",
        "image_filename": "leak_01.jpg",
    })
    assert resp.status_code == 200
    assert reports.docs[-1]["image_filename"] == "leak_01.jpg"


def test_post_reports_location_unknown_and_validation(client):
    tc, reports = client
    ok = tc.post("/reports", data={
        "description": "Garbage pile near bus stop",
        "location_precision": "unknown",
    })
    assert ok.status_code == 200
    assert ok.json()["location_precision"] == "unknown"

    # Missing description & transcript -> 422
    bad1 = tc.post("/reports", data={"latitude": "19.1", "longitude": "72.8"})
    assert bad1.status_code == 422

    # Missing coords when precision is exact -> 422
    bad2 = tc.post("/reports", data={"description": "Pothole", "location_precision": "exact"})
    assert bad2.status_code == 422

    # Invalid phone -> 422
    bad3 = tc.post("/reports", data={
        "description": "Pothole",
        "location_precision": "unknown",
        "phone": "abc",
    })
    assert bad3.status_code == 422


def test_voice_complaints_alias(client):
    tc, _reports = client
    resp = tc.post("/voice/complaints", json={
        "transcript": "Chakala signal ke paas pipe se paani beh raha hai",
        "language": "hi-IN",
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body["citizen_report_id"].startswith("MA-2026-")
    assert body["tracking_token"]


@pytest.mark.asyncio
async def test_perception_works_without_photo():
    res = await analyze_report({
        "report_id": "CIV-2026-9999",
        "description": "Water pipe leak near Chakala",
        "image_filename": "",
    })
    assert res["issue_type"] == "WATER_LEAKAGE"
    assert res["image_filename"] == ""
    assert res["confidence"] < 0.8
