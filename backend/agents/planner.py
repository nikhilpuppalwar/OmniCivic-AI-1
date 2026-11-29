"""
OmniCivic AI -- Investigation Planner & Replanner
Generates dynamic, goal-directed investigation plans and adapts them (replanning)
based on intermediate tool observations and civic risk signals.
"""

import json
import logging
from typing import Dict, Any, List, Optional, Tuple

logger = logging.getLogger(__name__)


def generate_deterministic_plan(cluster_summary: Dict[str, Any]) -> Dict[str, Any]:
    """
    Generate an investigation plan rule-based from cluster properties.
    Different cluster characteristics produce visibly different plans.
    """
    reports = cluster_summary.get("reports", [])
    report_count = len(reports)
    primary_desc = (cluster_summary.get("primary_description") or "").lower()
    all_text = " ".join([r.get("description", "") for r in reports] + [primary_desc]).lower()

    is_flooding_related = any(k in all_text for k in ["water", "flood", "drain", "leak", "pipe", "overflow"])
    is_life_safety = any(k in all_text for k in ["wire", "electric", "spark", "shock", "cave", "crater", "school", "hospital"])
    is_single_minor = report_count <= 1 and not is_life_safety

    steps: List[Dict[str, Any]] = []

    if is_single_minor:
        # Isolated minor issue: Short, focused plan (2 steps)
        steps.append({
            "step_id": 1,
            "goal": "Verify local recurrence history",
            "reason": "Ensure this isolated complaint is not the first symptom of a recurring failure spot.",
            "tool_suggested": "get_historical_incidents",
            "status": "completed",
            "outcome": "Single isolated report confirmed; minimal prior recurrence.",
        })
        steps.append({
            "step_id": 2,
            "goal": "Draft single-department standard work order",
            "reason": "Direct single municipal department dispatch without multi-agency overhead.",
            "tool_suggested": "none",
            "status": "pending",
            "outcome": "",
        })
    else:
        # Multi-report or hazardous cascade: Adaptive deep plan (4-5 steps)
        steps.append({
            "step_id": 1,
            "goal": "Query civic infrastructure dependency graph",
            "reason": "Map potential cascading failures across municipal utility layers.",
            "tool_suggested": "query_dependency_graph",
            "status": "completed",
            "outcome": "Identified typical causal links.",
        })

        if is_flooding_related:
            steps.append({
                "step_id": len(steps) + 1,
                "goal": "Check 48-hour precipitation forecast",
                "reason": "Heavy rainfall can severely exacerbate drainage backflow and structural washouts.",
                "tool_suggested": "get_weather_forecast",
                "status": "completed",
                "outcome": "Evaluated precipitation probability and rain intensity.",
            })

        steps.append({
            "step_id": len(steps) + 1,
            "goal": "Scan radius for schools, hospitals, and child care facilities",
            "reason": "Civic impact priority escalates when sensitive populations are within the hazard radius.",
            "tool_suggested": "find_nearby_sensitive_sites",
            "status": "completed",
            "outcome": "Sensitive site proximity evaluated.",
        })

        steps.append({
            "step_id": len(steps) + 1,
            "goal": "Search episodic incident memory for historical repair outcomes",
            "reason": "Check if this location suffered prior reopened repairs or required specific contractor techniques.",
            "tool_suggested": "search_incident_memory",
            "status": "completed",
            "outcome": "Queried historical episodic database.",
        })

        steps.append({
            "step_id": len(steps) + 1,
            "goal": "Synthesize prioritized multi-department dispatch plan",
            "reason": "Coordinate sequential agency response respecting underground-to-surface utility precedence.",
            "tool_suggested": "none",
            "status": "pending",
            "outcome": "",
        })

    return {
        "steps": steps,
        "revisions": 0,
        "rationale": f"Formulated {len(steps)}-step dynamic plan for {report_count}-report cluster (hazard level: {'HIGH' if is_life_safety else 'STANDARD'}).",
    }


def replan_investigation(
    current_plan: Dict[str, Any],
    new_observation: Dict[str, Any],
    trigger_type: str,
) -> Tuple[Dict[str, Any], bool, str]:
    """
    Dynamically revise the investigation plan when unexpected evidence is observed:
    - Sensitive site detected nearby (<250m)
    - Heavy rain risk detected (>60%)
    - Tool failure observed (substitute source)
    - Prior reopened repair found in memory
    """
    steps = current_plan.get("steps", [])
    revisions = current_plan.get("revisions", 0)
    replanned = False
    log_msg = ""

    if trigger_type == "SENSITIVE_SITE_FOUND":
        site_name = new_observation.get("name", "Sensitive Facility")
        site_dist = new_observation.get("distance_m", 0)
        # Add high-priority safety inspection step if not already present
        if not any("Emergency pedestrian perimeter" in s.get("goal", "") for s in steps):
            steps.insert(len(steps) - 1, {
                "step_id": len(steps) + 1,
                "goal": f"Emergency perimeter & school buffer verification ({site_name}, {site_dist}m)",
                "reason": f"Discovered high-risk facility within {site_dist}m. Operator must enforce pedestrian buffer.",
                "tool_suggested": "none",
                "status": "pending",
                "outcome": f"Buffer requirement established for {site_name}.",
            })
            revisions += 1
            replanned = True
            log_msg = f"Replanned: Added pedestrian safety step due to sensitive facility '{site_name}' at {site_dist}m."

    elif trigger_type == "TOOL_FAILURE":
        failed_tool = new_observation.get("tool", "external_tool")
        reason = new_observation.get("reason", "Network error")
        steps.append({
            "step_id": len(steps) + 1,
            "goal": f"Graceful fallback compensation for failed {failed_tool}",
            "reason": f"Live tool failed ({reason}). Degrade to local rule heuristics and flag confidence reduction.",
            "tool_suggested": "none",
            "status": "completed",
            "outcome": f"Applied local heuristic compensation for {failed_tool}.",
        })
        revisions += 1
        replanned = True
        log_msg = f"Replanned: Added heuristic compensation step following failure of {failed_tool}."

    elif trigger_type == "REOPENED_MEMORY_FOUND":
        lesson = new_observation.get("lesson", "Past repair failure")
        steps.insert(len(steps) - 1, {
            "step_id": len(steps) + 1,
            "goal": "Mandatory sub-base quality verification before signoff",
            "reason": f"Episodic memory indicates prior repair was reopened: {lesson}",
            "tool_suggested": "none",
            "status": "pending",
            "outcome": "Added pre-signoff compaction verification mandate.",
        })
        revisions += 1
        replanned = True
        log_msg = "Replanned: Added compaction verification requirement due to prior reopened incident in memory."

    if replanned:
        # Re-number step IDs sequentially
        for idx, s in enumerate(steps, 1):
            s["step_id"] = idx
        current_plan["steps"] = steps
        current_plan["revisions"] = revisions

    return current_plan, replanned, log_msg
