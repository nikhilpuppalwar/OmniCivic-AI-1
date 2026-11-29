import sys
import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

import pytest
from agents.planner import generate_deterministic_plan, replan_investigation


def test_minor_issue_plan_length():
    cluster = {
        "cluster_id": "test-minor",
        "primary_description": "Single flickering street lamp on corner",
        "reports": [
            {
                "id": "R1",
                "description": "Single flickering street lamp on corner",
                "category": "STREETLIGHT_OUTAGE",
                "severity": "LOW"
            }
        ]
    }
    plan = generate_deterministic_plan(cluster)
    assert len(plan["steps"]) == 2
    assert plan["steps"][0]["tool_suggested"] == "get_historical_incidents"
    assert "revisions" in plan


def test_cascade_issue_plan_length():
    cluster = {
        "cluster_id": "test-cascade",
        "primary_description": "Water main burst flooding school road with live electric wire sparks",
        "reports": [
            {"id": "R1", "description": "Water main burst flooding street"},
            {"id": "R2", "description": "Live electric wire spark hazard near school"}
        ]
    }
    plan = generate_deterministic_plan(cluster)
    assert len(plan["steps"]) >= 4
    tools = [s["tool_suggested"] for s in plan["steps"]]
    assert "find_nearby_sensitive_sites" in tools
    assert "query_dependency_graph" in tools


def test_replanning_on_sensitive_site():
    plan = {
        "steps": [
            {"step_id": 1, "goal": "Step 1", "tool_suggested": "query_dependency_graph", "status": "completed"},
            {"step_id": 2, "goal": "Synthesize response", "tool_suggested": "none", "status": "pending"}
        ],
        "revisions": 0
    }
    updated, replanned, msg = replan_investigation(
        current_plan=plan,
        new_observation={"name": "St. Xavier High School", "distance_m": 85},
        trigger_type="SENSITIVE_SITE_FOUND"
    )
    assert replanned is True
    assert updated["revisions"] == 1
    assert len(updated["steps"]) == 3
    assert any("St. Xavier High School" in s["goal"] for s in updated["steps"])
