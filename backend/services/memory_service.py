"""
OmniCivic AI -- Episodic Long-Term Memory Service
Maintains past resolved/reopened civic incident history and operator lessons.
Uses distance + issue-chain overlap similarity (no paid embeddings).
"""

import math
import logging
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone, timedelta

from db import memories_col

logger = logging.getLogger(__name__)
IST = timezone(timedelta(hours=5, minutes=30))


def _haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute Haversine distance in meters."""
    R = 6371000  # meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(delta_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(R * c, 1)


async def load_memories() -> List[Dict[str, Any]]:
    """Load all episodic memories from MongoDB."""
    try:
        return await memories_col().find({}, {"_id": 0}).to_list(None)
    except Exception as e:
        logger.error(f"[MEMORY] Failed to read memories from MongoDB: {e}")
        return []


async def save_memories(memories: List[Dict[str, Any]]) -> bool:
    """Replace all episodic memories in MongoDB (used for reset/seed)."""
    try:
        col = memories_col()
        await col.delete_many({})
        if memories:
            await col.insert_many([{**m} for m in memories])
        return True
    except Exception as e:
        logger.error(f"[MEMORY] Failed to write memories to MongoDB: {e}")
        return False


async def search_incident_memory(
    latitude: float,
    longitude: float,
    issue_chain: Optional[List[str]] = None,
    ward: str = "",
    radius_m: int = 1500,
) -> Dict[str, Any]:
    """
    Search episodic memory for past incidents with similar geo-location and causal chain.
    Returns matched memories with similarity scores and actionable operational lessons.
    """
    all_memories = await load_memories()
    if not all_memories:
        return {"matched": False, "count": 0, "results": [], "summary": "No past episodic memories available."}

    query_chain_set = set(c.upper().strip() for c in (issue_chain or []))
    scored_matches: List[Dict[str, Any]] = []

    for mem in all_memories:
        loc = mem.get("location", {})
        mem_lat = loc.get("latitude")
        mem_lon = loc.get("longitude")
        if mem_lat is None or mem_lon is None:
            continue

        dist_m = _haversine_distance(latitude, longitude, float(mem_lat), float(mem_lon))
        if dist_m > radius_m and (not ward or ward.lower() not in mem.get("ward", "").lower()):
            continue

        # Chain overlap (Jaccard similarity)
        mem_chain_set = set(c.upper().strip() for c in mem.get("chain", []))
        if query_chain_set and mem_chain_set:
            intersection = query_chain_set.intersection(mem_chain_set)
            union = query_chain_set.union(mem_chain_set)
            chain_overlap = len(intersection) / len(union) if union else 0.0
        else:
            chain_overlap = 0.5  # Neutral if chain unknown

        # Spatial score (1.0 at 0m, 0.0 at radius_m)
        spatial_score = max(0.0, 1.0 - (dist_m / radius_m))

        # Overall explainable similarity (60% chain overlap + 40% spatial proximity)
        similarity = round(0.6 * chain_overlap + 0.4 * spatial_score, 3)

        if similarity >= 0.25:
            # Derive actionable operational lesson
            influence = "Standard past context"
            if mem.get("outcome") == "reopened":
                influence = f"Prior repair REOPENED ({mem.get('reopened_count', 1)}x). Recommend mandatory compaction/quality check before signoff."
            elif mem.get("final_priority") == "CRITICAL":
                influence = f"Prior incident in ward was CRITICAL. Elevated risk factor recommended."

            scored_matches.append({
                "incident_id": mem.get("incident_id"),
                "ward": mem.get("ward"),
                "distance_m": dist_m,
                "chain": mem.get("chain"),
                "outcome": mem.get("outcome"),
                "lesson": mem.get("lesson"),
                "operator_edits": mem.get("operator_edits"),
                "similarity": similarity,
                "influence": influence,
            })

    scored_matches.sort(key=lambda x: x["similarity"], reverse=True)
    top_matches = scored_matches[:3]

    if top_matches:
        best = top_matches[0]
        summary = f"Found {len(top_matches)} similar historical incident(s). Top match {best['incident_id']} (similarity {best['similarity']}): {best['lesson']}"
        return {
            "matched": True,
            "count": len(top_matches),
            "results": top_matches,
            "summary": summary,
        }
    else:
        return {
            "matched": False,
            "count": 0,
            "results": [],
            "summary": f"No similar incidents found within {radius_m}m or matching ward.",
        }


async def record_incident_resolution_memory(
    incident: Dict[str, Any],
    outcome: str = "resolved",
    operator_notes: str = "",
) -> Optional[Dict[str, Any]]:
    """
    Upsert an episodic memory entry from a reviewed or resolved incident into MongoDB.
    Sole writer convention: Called via orchestrator.
    """
    inc_id = incident.get("incident_id") or incident.get("id")
    if not inc_id:
        return None

    loc = incident.get("cluster") or incident.get("location") or {}
    center_lat = loc.get("center_lat") or loc.get("latitude", 19.1136)
    center_lon = loc.get("center_lon") or loc.get("longitude", 72.8697)

    rc = incident.get("root_cause", {})
    chain = rc.get("chain", []) or incident.get("causal_chain", [])
    impact = incident.get("impact_score", {})
    priority = impact.get("priority") or incident.get("priority", "MEDIUM")

    plan = incident.get("response_plan", {})
    steps = plan.get("steps", [])
    step_depts = [s.get("department_name") or s.get("department", "") for s in steps]
    plan_summary = " -> ".join(filter(None, step_depts))

    lesson = operator_notes or f"Sequential coordination of {len(steps)} departments successfully addressed {len(chain)}-stage failure cascade."
    if outcome == "reopened":
        lesson = f"Resolution failed. Sub-surface inspection required before closing {chain[-1] if chain else 'incident'}."

    entry = {
        "incident_id": inc_id,
        "ward": incident.get("ward", "Municipal Ward"),
        "location": {"latitude": center_lat, "longitude": center_lon},
        "chain": chain,
        "final_priority": priority,
        "response_plan_summary": plan_summary,
        "outcome": outcome,
        "operator_edits": operator_notes,
        "lesson": lesson,
        "reopened_count": 1 if outcome == "reopened" else 0,
        "timestamp": datetime.now(IST).isoformat(),
    }

    await memories_col().replace_one(
        {"incident_id": inc_id},
        entry,
        upsert=True,
    )
    return entry
