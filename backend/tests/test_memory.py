import sys
import os
import pytest

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

import services.memory_service as mem_svc
from services.memory_service import search_incident_memory, record_incident_resolution_memory


async def _async_return(val):
    return val


@pytest.mark.asyncio
async def test_search_memory_matches_similar(monkeypatch):
    mock_memories = [
        {
            "incident_id": "INC-2025-089",
            "ward": "Ward 4 (F/North)",
            "location": {"latitude": 19.0178, "longitude": 72.8478},
            "chain": ["WATER_MAIN_BURST", "ROAD_CAVEOUT"],
            "final_priority": "CRITICAL",
            "response_plan_summary": "Water Dept -> Roads Dept",
            "outcome": "reopened",
            "operator_edits": "Compaction check required",
            "lesson": "Deep trench compaction required before sealing road.",
            "reopened_count": 1,
            "timestamp": "2025-11-14T10:00:00+05:30",
        }
    ]
    monkeypatch.setattr(mem_svc, "load_memories", lambda: _async_return(mock_memories))

    results = await search_incident_memory(
        latitude=19.0178,
        longitude=72.8478,
        issue_chain=["WATER_MAIN_BURST", "ROAD_CAVEOUT"],
        ward="Ward 4 (F/North)",
        radius_m=2000
    )
    assert results["matched"] is True
    assert results["count"] > 0
    top = results["results"][0]
    assert "similarity" in top
    assert top["similarity"] >= 0.25
    assert len(top["lesson"]) > 0


@pytest.mark.asyncio
async def test_record_and_search_new_memory(monkeypatch):
    stored = []

    async def mock_load():
        return list(stored)

    class MockCol:
        async def replace_one(self, filt, doc, upsert=False):
            for i, item in enumerate(stored):
                if item.get("incident_id") == filt.get("incident_id"):
                    stored[i] = doc
                    return
            stored.append(doc)

    monkeypatch.setattr(mem_svc, "load_memories", mock_load)
    monkeypatch.setattr(mem_svc, "memories_col", lambda: MockCol())

    # Initially empty
    assert len(await mem_svc.load_memories()) == 0

    # Record an incident
    incident_data = {
        "id": "INC-TEST-01",
        "ward": "Ward 9",
        "category": "DRAINAGE_BACKUP",
        "location": {"latitude": 19.1000, "longitude": 72.8500},
        "causal_chain": ["HEAVY_RAIN", "DRAINAGE_BACKUP"],
        "critic_evaluation": {"lessons_learned": ["Clear debris before monsoon"]},
        "priority": "HIGH"
    }
    rec = await mem_svc.record_incident_resolution_memory(
        incident=incident_data,
        outcome="resolved",
        operator_notes="Cleared culvert and restored flow."
    )
    assert rec is not None
    assert rec["incident_id"] == "INC-TEST-01"

    # Search it back
    found = await mem_svc.search_incident_memory(
        latitude=19.1001,
        longitude=72.8501,
        issue_chain=["DRAINAGE_BACKUP"],
        ward="Ward 9"
    )
    assert found["matched"] is True
    assert len(found["results"]) == 1
    assert found["results"][0]["incident_id"] == "INC-TEST-01"
    assert found["results"][0]["similarity"] > 0.5
