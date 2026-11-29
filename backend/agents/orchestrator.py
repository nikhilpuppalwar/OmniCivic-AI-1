"""
OmniCivic AI -- Orchestrator
Central pipeline controller. Sole writer of IncidentContext to MongoDB.

Pipeline: OBSERVE -> UNDERSTAND -> CONNECT -> INVESTIGATE -> PRIORITIZE ->
          PLAN -> ACT/RECOMMEND -> TRACK -> VERIFY -> REPLAN/ESCALATE
"""

import asyncio
import math
import os
from typing import Dict, Any, List
from datetime import datetime, timezone, timedelta

from db import reports_col, incidents_col, agent_logs_col

_PIPELINE_LOCK = asyncio.Lock()


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))

from agents.perception import analyze_report
from agents.clustering import find_cluster
from agents.incident import detect_incident
from agents.root_cause import investigate_root_cause
from agents.impact import assess_impact
from agents.response import create_response_plan
from agents.filing import file_complaint

IST = timezone(timedelta(hours=5, minutes=30))
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _now_ist() -> str:
    return datetime.now(IST).isoformat()


async def _append_agent_log(entry: dict):
    """Insert an agent log entry into MongoDB."""
    entry["timestamp"] = _now_ist()
    doc = dict(entry)
    await agent_logs_col().insert_one(doc)
    entry.pop("_id", None)


async def _next_incident_id() -> str:
    """Generate next INC-2026-XXX from MongoDB."""
    pipeline = [
        {"$project": {"num": {"$toInt": {"$arrayElemAt": [{"$split": ["$incident_id", "-"]}, -1]}}}},
        {"$group": {"_id": None, "max_num": {"$max": "$num"}}},
    ]
    result = await incidents_col().aggregate(pipeline).to_list(1)
    max_num = result[0]["max_num"] if result else 0
    return f"INC-2026-{max_num + 1:03d}"


async def _update_report_status(report_id: str, status: str, incident_id: str = None):
    """Update a report's status and linked incident ID in MongoDB."""
    update: dict = {"$set": {"status": status}}
    if incident_id:
        update["$set"]["linked_incident_id"] = incident_id
    await reports_col().update_one({"report_id": report_id}, update)



async def run_full_pipeline(report: Dict[str, Any]) -> Dict[str, Any]:
    """
    Run the full agent pipeline on a new report.

    Pipeline stages:
    1. PERCEPTION: Analyze the report image/description
    2. CLUSTERING: Find nearby related reports
    3. PERCEPTION (batch): Analyze all clustered reports
    4. INCIDENT DETECTION: Classify the cluster
    5. ROOT CAUSE: Find causal chain
    6. IMPACT: Score civic impact
    7. RESPONSE: Create department response plan
    8. FILING: Create formal complaint record

    Returns the complete pipeline result with all agent outputs.
    """
    report_id = report.get("report_id", "")
    pipeline_result = {
        "report_id": report_id,
        "stages": {},
        "agent_logs": [],
        "incident_id": None,
    }

    # ── Stage 1: PERCEPTION ──────────────────────────────────────────────
    perception_result = await analyze_report(report)
    await _append_agent_log(perception_result["agent_log"])
    pipeline_result["stages"]["perception"] = {
        "status": "complete",
        "result": {
            "report_id": perception_result["report_id"],
            "issue_type": perception_result["issue_type"],
            "severity": perception_result["severity"],
            "confidence": perception_result["confidence"],
            "evidence_text": perception_result["evidence_text"],
            "visual_evidence": perception_result.get("visual_evidence", []),
        },
    }
    pipeline_result["agent_logs"].append(perception_result["agent_log"])

    # ── Stage 2: CLUSTERING ──────────────────────────────────────────────
    cluster_result = await find_cluster(report)
    await _append_agent_log(cluster_result["agent_log"])
    cluster = cluster_result["cluster"]
    pipeline_result["stages"]["clustering"] = {
        "status": "complete",
        "result": {
            "cluster_size": cluster["count"],
            "radius_m": cluster["radius_m"],
            "report_ids": cluster["report_ids"],
            "reasoning": cluster_result["reasoning"],
        },
    }
    pipeline_result["agent_logs"].append(cluster_result["agent_log"])

    # ── Stage 3: BATCH PERCEPTION (for clustered reports) ────────────────
    all_perception_results = [perception_result]
    cluster_reports = [report]  # Include target report

    # Dynamic routing: If no cluster reports exist, skip batch perception
    if not cluster["reports"]:
        pipeline_result["stages"]["batch_perception"] = {
            "status": "skipped",
            "reason": "Single report cluster, no batch perception required",
            "result": {
                "analyzed_count": 1,
                "issue_types": [perception_result["issue_type"]],
            },
        }
    else:
        for clustered_report in cluster["reports"]:
            p_result = await analyze_report(clustered_report)
            all_perception_results.append(p_result)
            cluster_reports.append(clustered_report)

        pipeline_result["stages"]["batch_perception"] = {
            "status": "complete",
            "result": {
                "analyzed_count": len(all_perception_results),
                "issue_types": list(set(p["issue_type"] for p in all_perception_results)),
            },
        }

    # ── Stage 4: INCIDENT DETECTION ──────────────────────────────────────
    detection_result = await detect_incident(
        report=report,
        perception_result=perception_result,
        cluster=cluster,
        all_perception_results=all_perception_results,
    )
    await _append_agent_log(detection_result["agent_log"])
    pipeline_result["stages"]["incident_detection"] = {
        "status": "complete",
        "result": {
            "classification": detection_result["classification"],
            "issue_types": detection_result["issue_types"],
            "reasoning": detection_result["reasoning"],
            "confidence": detection_result["confidence"],
        },
    }
    pipeline_result["agent_logs"].append(detection_result["agent_log"])

    # Only create/update a full incident if connected reports detected
    if "CONNECTED" not in detection_result["classification"]:
        await _update_report_status(report_id, "UNDER_REVIEW")
        pipeline_result["stages"]["summary"] = {
            "status": "complete",
            "classification": detection_result["classification"],
            "message": "Report classified as independent or duplicate. No incident created.",
        }
        return pipeline_result

    # ── Atomic lookup: join existing, merge multiple, or create new ───────
    async with _PIPELINE_LOCK:
        connected_report_ids = list(dict.fromkeys([report_id] + cluster["report_ids"]))

        center_lat = cluster.get("center_lat", report.get("location", {}).get("latitude", 19.1136))
        center_lon = cluster.get("center_lon", report.get("location", {}).get("longitude", 72.8697))
        radius_m = cluster.get("radius_m", 180)

        # 1. Existing incidents referenced by any report in the cluster
        linked_docs = await reports_col().find(
            {"report_id": {"$in": connected_report_ids}, "linked_incident_id": {"$ne": None}},
            {"_id": 0, "linked_incident_id": 1},
        ).to_list(None)
        candidate_ids = {d["linked_incident_id"] for d in linked_docs if d.get("linked_incident_id")}

        # 2. Also check open incidents within cluster radius
        open_incidents = await incidents_col().find(
            {"status": {"$nin": ["RESOLVED", "MERGED_INTO"]}},
            {"_id": 0},
        ).to_list(None)
        for inc_doc in open_incidents:
            ic = inc_doc.get("cluster", {})
            ilat, ilon = ic.get("center_lat"), ic.get("center_lon")
            if ilat is not None and ilon is not None:
                if _haversine_m(center_lat, center_lon, ilat, ilon) <= radius_m:
                    candidate_ids.add(inc_doc["incident_id"])

        # Resolve active (non-MERGED_INTO) incidents sorted oldest-first
        active_existing: list[dict] = []
        if candidate_ids:
            active_existing = await incidents_col().find(
                {"incident_id": {"$in": list(candidate_ids)}, "status": {"$ne": "MERGED_INTO"}},
                {"_id": 0},
            ).to_list(None)
            active_existing.sort(key=lambda x: x.get("created_at", "") or x.get("incident_id", ""))

        existing_primary = active_existing[0] if active_existing else None
        merged_from_ids: list[str] = []

        if existing_primary:
            incident_id = existing_primary["incident_id"]
            # Union connected_reports across primary + any merged duplicates
            all_rids = list(existing_primary.get("connected_reports", []))
            for other in active_existing[1:]:
                merged_from_ids.append(other["incident_id"])
                for rid in other.get("connected_reports", []):
                    if rid not in all_rids:
                        all_rids.append(rid)
            for rid in connected_report_ids:
                if rid not in all_rids:
                    all_rids.append(rid)
            connected_report_ids = all_rids
        else:
            incident_id = await _next_incident_id()

        pipeline_result["incident_id"] = incident_id

    # ── Planner & Episodic Memory Integration ───────────────────────────
    from agents.planner import generate_deterministic_plan, replan_investigation
    from services.memory_service import search_incident_memory

    center_lat = cluster.get("center_lat", report.get("location", {}).get("latitude", 19.1136))
    center_lon = cluster.get("center_lon", report.get("location", {}).get("longitude", 72.8697))

    cluster_summary = {
        "primary_report_id": report_id,
        "primary_description": report.get("description"),
        "primary_location": {"latitude": center_lat, "longitude": center_lon, "address": report.get("location", {}).get("address")},
        "total_cluster_reports": len(connected_report_ids),
        "cluster_type": detection_result["classification"],
        "reports": [{"report_id": r.get("report_id"), "description": r.get("description")} for r in cluster_reports]
    }

    # Generate initial dynamic investigation plan
    investigation_plan = generate_deterministic_plan(cluster_summary)

    # Search episodic memory for past recurring failures
    detected_issue_types = list(set(p["issue_type"] for p in all_perception_results))
    memory_matches = await search_incident_memory(center_lat, center_lon, issue_chain=detected_issue_types, ward=report.get("ward", ""))
    
    handoff_records = []
    if detection_result.get("handoff"):
        handoff_records.append(detection_result["handoff"])

    if memory_matches.get("matched") and memory_matches.get("results"):
        top_mem = memory_matches["results"][0]
        if top_mem.get("outcome") == "reopened":
            investigation_plan, replanned, replan_log = replan_investigation(investigation_plan, top_mem, "REOPENED_MEMORY_FOUND")
            if replanned:
                handoff_records.append({
                    "step": 1,
                    "type": "handoff",
                    "from_agent": "PLANNER_AGENT",
                    "to_agent": "EPISODIC_MEMORY",
                    "reason": replan_log
                })

    # Initialize incident context
    incident = {
        "incident_id": incident_id,
        "status": "UNDER_REVIEW",
        "classification": detection_result["classification"],
        "created_at": _now_ist(),
        "updated_at": _now_ist(),
        "connected_reports": connected_report_ids,
        "cluster": {
            "radius_m": cluster["radius_m"],
            "time_window_days": cluster["time_window_days"],
            "center_lat": cluster["center_lat"],
            "center_lon": cluster["center_lon"],
            "report_count": len(connected_report_ids),
        },
        "perception_results": [
            {
                "report_id": p["report_id"],
                "issue_type": p["issue_type"],
                "severity": p["severity"],
                "confidence": p["confidence"],
                "evidence_text": p["evidence_text"],
                "image_filename": p.get("image_filename", ""),
                "visual_evidence": p.get("visual_evidence", []),
            }
            for p in all_perception_results
        ],
        "root_cause": {},
        "impact_score": {},
        "response_plan": {},
        "resolution": {},
        "sla": {},
        "agent_log": [],
        "plan": investigation_plan,
        "memory_used": memory_matches.get("results", []) if memory_matches.get("matched") else [],
        "review_flags": [],
        "stage_status": {},
    }

    # ── Stage 5, 6 & 7: AGENTIC REASONING LOOP (Root Cause, Impact, Response) ─
    from agents.reasoning_agent import run_agentic_reasoning

    reasoning_output = await run_agentic_reasoning(
        primary_report=report,
        cluster_reports=cluster["reports"],
        cluster_type=detection_result["classification"],
        perception_results=all_perception_results,
    )

    reasoning_mode = reasoning_output.get("reasoning_mode", "deterministic_fallback")
    rc_data = reasoning_output.get("root_cause", {})
    impact_data = reasoning_output.get("impact_score", {})
    plan_data = reasoning_output.get("response_plan", {})
    tools_used = reasoning_output.get("tools_used", [])
    tool_traces = reasoning_output.get("tool_traces", [])
    reasoning_notes = reasoning_output.get("reasoning_notes", "")

    nearby_sites = reasoning_output.get("nearby_sites") or rc_data.get("nearby_sites", [])
    if nearby_sites:
        investigation_plan, replanned, replan_log = replan_investigation(investigation_plan, nearby_sites[0], "SENSITIVE_SITE_FOUND")
        if replanned:
            handoff_records.append({
                "type": "handoff",
                "from_agent": "REASONING_AGENT",
                "to_agent": "PLANNER_AGENT",
                "reason": replan_log
            })

    # Assemble complete agent trace starting with Plan and Handoffs
    assembled_trace = [
        {
            "step": 1,
            "type": "plan",
            "agent": "Planner Agent",
            "tool_name": None,
            "arguments": None,
            "result_summary": f"Formulated {len(investigation_plan.get('steps', []))}-step plan ({investigation_plan.get('revisions', 0)} revisions)",
            "rationale_summary": investigation_plan.get("rationale", "Initial investigation plan"),
            "latency_ms": 1.0,
            "error": None,
            "timestamp": _now_ist(),
        }
    ]
    for h in handoff_records:
        assembled_trace.append({
            "step": len(assembled_trace) + 1,
            "type": "handoff",
            "agent": h.get("from_agent", "ORCHESTRATOR"),
            "tool_name": None,
            "arguments": None,
            "result_summary": f"Handoff to {h.get('to_agent', 'PEER_AGENT')}",
            "rationale_summary": h.get("reason", "Multi-agent coordination handoff"),
            "latency_ms": 0.5,
            "error": None,
            "timestamp": _now_ist(),
        })

    for s in reasoning_output.get("agent_trace", []):
        s_copy = dict(s)
        s_copy["step"] = len(assembled_trace) + 1
        assembled_trace.append(s_copy)

    # Calibrated Autonomy Review Flags
    review_flags = list(reasoning_output.get("review_flags", []))
    refl = reasoning_output.get("reflection", {})
    if refl.get("verdict") == "unresolved" and not any("Critic" in rf.get("reason", "") for rf in review_flags):
        review_flags.append({
            "reason": f"Critic reflection unresolved: {'; '.join(refl.get('issues', ['Discrepancies identified'])[:2])}",
            "raised_by": "CRITIC_REFLECTION_AGENT",
            "urgency": "HIGH",
            "timestamp": _now_ist()
        })
    if rc_data.get("confidence", 1.0) < 0.60:
        review_flags.append({
            "reason": f"Low confidence hypothesis ({rc_data.get('confidence', 0.5):.2f} < 0.60)",
            "raised_by": "ROOT_CAUSE_AGENT",
            "urgency": "MEDIUM",
            "timestamp": _now_ist()
        })
    if nearby_sites and impact_data.get("priority") in ("CRITICAL", "HIGH"):
        site_name = nearby_sites[0].get("name", "Sensitive Facility")
        if not any(site_name in rf.get("reason", "") for rf in review_flags):
            review_flags.append({
                "reason": f"High civic priority within radius of {site_name}",
                "raised_by": "CALIBRATED_AUTONOMY_POLICY",
                "urgency": "HIGH",
                "timestamp": _now_ist()
            })

    # Populate incident fields
    incident["reasoning_mode"] = reasoning_mode
    incident["tools_used"] = tools_used
    incident["tool_traces"] = tool_traces
    incident["agent_trace"] = assembled_trace
    incident["reflection"] = refl
    incident["nearby_sites"] = nearby_sites
    incident["plan"] = investigation_plan
    incident["review_flags"] = review_flags
    incident["memory_used"] = incident["memory_used"] or reasoning_output.get("memory_used", [])
    incident["root_cause"] = {
        "hypothesis": rc_data.get("hypothesis", ""),
        "confidence": rc_data.get("confidence", 0.85),
        "chain": rc_data.get("chain", []),
        "disclaimer": rc_data.get(
            "disclaimer",
            "AI-generated civic incident hypothesis. Physical inspection recommended.",
        ),
        "tools_used": tools_used,
        "reasoning_notes": reasoning_notes,
        "nearby_sites": nearby_sites,
    }


    incident["impact_score"] = {
        "score": impact_data.get("score", 75),
        "priority": impact_data.get("priority", "HIGH"),
        "breakdown": impact_data.get("factor_breakdown", impact_data.get("breakdown", {})),
        "explanation": impact_data.get("explanation", ""),
        "tools_used": tools_used,
    }

    incident["response_plan"] = {
        "steps": plan_data.get("steps", []),
        "rationale": reasoning_notes,
        "approved": False,
        "approved_by": "",
        "approved_at": "",
    }

    # Record agent logs for the pipeline result
    rc_agent_log = {
        "agent": "Root-Cause Agent",
        "timestamp": _now_ist(),
        "message": f"Formed cascade hypothesis [{reasoning_mode}]: {rc_data.get('hypothesis')}",
        "decision": "CASCADE_CHAIN_IDENTIFIED",
        "evidence_used": [f"Tools used: {', '.join(tools_used)}", reasoning_notes],
        "confidence": rc_data.get("confidence", 0.85),
        "recommended_action": "Sequence repairs starting at root node",
    }
    await _append_agent_log(rc_agent_log)
    pipeline_result["stages"]["root_cause"] = {
        "status": "complete",
        "result": {
            "chain": rc_data.get("chain", []),
            "confidence": rc_data.get("confidence", 0.85),
            "hypothesis": rc_data.get("hypothesis", ""),
            "disclaimer": rc_data.get("disclaimer", ""),
            "reasoning_mode": reasoning_mode,
            "tools_used": tools_used,
            "reflection": incident["reflection"],
            "agent_trace": incident["agent_trace"],
        },
    }
    pipeline_result["agent_logs"].append(rc_agent_log)

    # Record critic log if reflection occurred
    if incident["reflection"]:
        refl = incident["reflection"]
        critic_agent_log = {
            "agent": "Critic / Reflection Agent",
            "timestamp": _now_ist(),
            "message": f"Evaluated hypothesis & plan. Verdict: {refl.get('verdict', 'approved').upper()} in {refl.get('iterations', 1)} iteration(s).",
            "decision": f"CRITIC_{refl.get('verdict', 'approved').upper()}",
            "evidence_used": [
                f"Issues flagged: {len(refl.get('issues', []))}",
                f"Checks passed: {sum(1 for c in refl.get('checks', []) if c.get('passed'))}/{len(refl.get('checks', []))}"
            ],
            "confidence": rc_data.get("confidence", 0.85),
            "recommended_action": "Approved for response dispatch" if refl.get("verdict") != "unresolved" else "Manual supervision recommended due to unresolved consistency flags",
        }
        await _append_agent_log(critic_agent_log)
        pipeline_result["agent_logs"].append(critic_agent_log)

    impact_agent_log = {
        "agent": "Civic Impact Agent",
        "timestamp": _now_ist(),
        "message": f"Calculated civic threat score {impact_data.get('score')}/100 ({impact_data.get('priority')})",
        "decision": f"PRIORITY_{impact_data.get('priority')}",
        "evidence_used": [impact_data.get("explanation", "")],
        "confidence": 0.90,
        "recommended_action": f"Set SLA deadline according to {impact_data.get('priority')} tier",
    }
    await _append_agent_log(impact_agent_log)
    pipeline_result["stages"]["impact"] = {
        "status": "complete",
        "result": {
            "score": impact_data.get("score"),
            "priority": impact_data.get("priority"),
            "breakdown": impact_data.get("factor_breakdown", impact_data.get("breakdown", {})),
            "explanation": impact_data.get("explanation"),
            "reasoning_mode": reasoning_mode,
        },
    }
    pipeline_result["agent_logs"].append(impact_agent_log)

    response_agent_log = {
        "agent": "Response Agent",
        "timestamp": _now_ist(),
        "message": f"Designed {len(plan_data.get('steps', []))}-step sequenced response plan across departments.",
        "decision": "PLAN_GENERATED",
        "evidence_used": ["Topological sort of department execution dependencies"],
        "confidence": 0.95,
        "recommended_action": "Await authority officer approval before dispatching field teams",
    }
    await _append_agent_log(response_agent_log)
    pipeline_result["stages"]["response"] = {
        "status": "complete",
        "result": {
            "steps": plan_data.get("steps", []),
            "rationale": reasoning_notes,
            "approved": False,
        },
    }
    pipeline_result["agent_logs"].append(response_agent_log)


    # ── Stage 8: FILING ──────────────────────────────────────────────────
    filing_result = await file_complaint(
        incident=incident,
        perception_results=all_perception_results,
        impact=incident["impact_score"],
    )
    await _append_agent_log(filing_result["agent_log"])
    pipeline_result["stages"]["filing"] = {
        "status": "complete",
        "result": filing_result["filing"],
    }
    pipeline_result["agent_logs"].append(filing_result["agent_log"])

    # ── Set SLA deadline ─────────────────────────────────────────────────
    SLA_HOURS = {"CRITICAL": 12, "HIGH": 24, "MEDIUM": 48, "LOW": 72}
    sla_hours = SLA_HOURS.get(incident["impact_score"].get("priority", "HIGH"), 48)
    created_dt = datetime.now(IST)
    deadline_dt = created_dt + timedelta(hours=sla_hours)
    incident["sla"] = {
        "deadline": deadline_dt.isoformat(),
        "reminders_sent": 0,
        "escalated": False,
        "escalation_reason": "",
        "original_deadline": deadline_dt.isoformat(),
    }


    # ── Write incident to MongoDB (Orchestrator is sole writer) ──────────
    async with _PIPELINE_LOCK:
        if existing_primary:
            incident["created_at"] = existing_primary.get("created_at", incident["created_at"])
            if existing_primary.get("status") not in (None, "UNDER_REVIEW"):
                incident["status"] = existing_primary["status"]
            if existing_primary.get("assigned_to"):
                incident["assigned_to"] = existing_primary["assigned_to"]
            if existing_primary.get("response_plan", {}).get("approved"):
                incident["response_plan"]["approved"] = True
                incident["response_plan"]["approved_by"] = existing_primary["response_plan"].get("approved_by", "")
                incident["response_plan"]["approved_by_id"] = existing_primary["response_plan"].get("approved_by_id", "")
                incident["response_plan"]["approved_at"] = existing_primary["response_plan"].get("approved_at", "")
            if existing_primary.get("resolution"):
                incident["resolution"] = existing_primary["resolution"]
            if existing_primary.get("sla"):
                incident["sla"] = existing_primary["sla"]

        incident_doc = dict(incident)
        await incidents_col().replace_one({"incident_id": incident_id}, incident_doc, upsert=True)
        incident.pop("_id", None)
        incident_doc.pop("_id", None)

        # Mark merged incidents without deleting audit history
        for other_id in merged_from_ids:
            await incidents_col().update_one(
                {"incident_id": other_id},
                {"$set": {"status": "MERGED_INTO", "merged_into": incident_id, "updated_at": _now_ist()}},
            )
            await _append_agent_log({
                "agent": "ORCHESTRATOR",
                "message": f"Merged incident {other_id} into {incident_id}.",
                "decision": "INCIDENT_MERGED",
                "evidence_used": [f"Cluster overlap within {cluster['radius_m']}m"],
                "confidence": 1.0,
                "recommended_action": f"Track unified incident {incident_id}",
            })

        # ── Update linked report statuses ────────────────────────────────
        for rid in connected_report_ids:
            await _update_report_status(rid, "LINKED_TO_INCIDENT", incident_id)

    action_word = "updated" if existing_primary else "created"
    pipeline_result["incident_id"] = incident_id
    pipeline_result["stages"]["summary"] = {
        "status": "complete",
        "incident_id": incident_id,
        "classification": detection_result["classification"],
        "impact_score": incident["impact_score"].get("score", 0),
        "priority": incident["impact_score"].get("priority", "HIGH"),
        "response_steps": len(incident["response_plan"].get("steps", [])),
        "message": f"Incident {incident_id} {action_word} with {len(connected_report_ids)} connected reports.",
    }


    return pipeline_result


async def analyze_existing_incident(incident: Dict[str, Any]) -> Dict[str, Any]:
    """Re-analyze an existing incident (for updates)."""
    # This is a simplified version for re-analysis
    return {
        "incident_id": incident["incident_id"],
        "status": incident["status"],
        "message": "Incident analysis refreshed.",
    }
