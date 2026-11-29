"""
OmniCivic AI -- Incident Detection Agent
Rule-based classification over clusters, LLM narrates the reasoning.
"""

from typing import Dict, Any, List

from tools.incident_tools import classify_cluster, get_unique_issue_types
from services.ai_service import generate_narrative


async def detect_incident(
    report: Dict[str, Any],
    perception_result: Dict[str, Any],
    cluster: Dict[str, Any],
    all_perception_results: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Incident Detection Agent: Classify whether a cluster of reports represents
    an independent complaint, duplicate, or connected incident.

    Classifications:
    - INDEPENDENT_COMPLAINTS: single report, no cluster
    - DUPLICATE_REPORTS: same issue type, close proximity
    - POSSIBLE_CONNECTED_INCIDENT: 2-3 related types
    - HIGH_CONFIDENCE_CONNECTED_INCIDENT: 4+ types or high diversity

    Returns classification with reasoning and agent log.
    """
    cluster_reports = cluster.get("reports", [])
    cluster_count = cluster.get("count", 0)
    report_id = report.get("report_id", "")

    # Count unique issue types across all perception results
    issue_types = get_unique_issue_types(all_perception_results)
    unique_type_count = len(issue_types)

    # Count same-type reports
    target_type = perception_result.get("issue_type", "")
    same_type_count = sum(
        1 for p in all_perception_results
        if p.get("issue_type") == target_type
    )

    # Rule-based classification
    classification = classify_cluster(
        report_count=cluster_count + 1,  # Include the target report
        unique_issue_types=unique_type_count,
        same_type_count=same_type_count,
    )

    type_list = ", ".join(issue_types)

    # Hard negative guardrail: verify that multiple issue types actually share a causal link in civic_dependencies.json
    handoff_record = None
    if "CONNECTED" in classification and unique_type_count >= 2:
        from services.external_tools import query_dependency_graph
        has_causal_link = False
        for t1 in issue_types:
            dep_info = query_dependency_graph(t1)
            targets = [c.get("target") for c in dep_info.get("can_cause", [])]
            caused_by = dep_info.get("caused_by", [])
            for t2 in issue_types:
                if t1 != t2 and (t2 in targets or t2 in caused_by):
                    has_causal_link = True
                    break
            if has_causal_link:
                break

        if not has_causal_link and (cluster_count + 1) <= 3:
            classification = "INDEPENDENT_COMPLAINTS"
            handoff_record = {
                "type": "handoff",
                "from_agent": "INCIDENT_DETECTION_AGENT",
                "to_agent": "GRAPH_VALIDATOR",
                "reason": f"No dependency graph link between {type_list}; classified as INDEPENDENT_COMPLAINTS to prevent false cascade merge.",
            }

    # Generate LLM reasoning
    reasoning = await generate_narrative(
        system_prompt=(
            "You are a civic incident analyst. Explain your incident detection "
            "classification in 2-3 sentences. Be precise about the evidence."
        ),
        user_prompt=(
            f"Report {report_id} triggered analysis.\n"
            f"Cluster size: {cluster_count + 1} reports\n"
            f"Issue types found: {type_list}\n"
            f"Same-type reports: {same_type_count}\n"
            f"Classification: {classification}\n\n"
            "Explain why this classification was chosen based on the evidence."
        ),
        fallback_text=(
            f"Based on {cluster_count + 1} reports with {unique_type_count} distinct issue types "
            f"({type_list}), classified as {classification}. "
            f"{'The diversity of issue types and spatial clustering strongly suggests a connected underlying incident.' if 'CONNECTED' in classification else 'Reports appear to be independent or duplicate filings.'}"
        ),
    )

    confidence = _calculate_detection_confidence(
        classification, cluster_count + 1, unique_type_count
    )

    autonomous_checks = []
    # Autonomous secondary check for low confidence POSSIBLE_CONNECTED
    if classification == "POSSIBLE_CONNECTED_INCIDENT" and confidence < 0.75:
        from services.external_tools import get_historical_incidents
        primary_loc = report.get("location", {})
        plat = primary_loc.get("latitude", 0.0)
        plon = primary_loc.get("longitude", 0.0)
        priors = get_historical_incidents(plat, plon, 180)
        prior_count = priors.get("total_nearby", 0)

        if prior_count > 0:
            confidence = min(0.85, confidence + 0.10)
            check_msg = f"Autonomous secondary check: Found {prior_count} prior incidents within 180m; elevated connectivity confidence to {confidence:.2f}"
            autonomous_checks.append(check_msg)
            reasoning += f" Secondary tool check revealed {prior_count} prior incidents in immediate vicinity, reinforcing localized causal link."
        else:
            check_msg = f"Autonomous secondary check: Checked historical incidents within 180m; no repeats found; confidence maintained at {confidence:.2f}"
            autonomous_checks.append(check_msg)

    evidence_used = [
        f"Cluster size: {cluster_count + 1} reports",
        f"Unique issue types: {unique_type_count} ({type_list})",
        f"Same-type reports: {same_type_count}",
    ] + autonomous_checks

    agent_log = {
        "agent": "INCIDENT_DETECTION_AGENT",
        "decision": classification,
        "evidence_used": evidence_used,
        "confidence": confidence,
        "recommended_action": (
            "Create incident and proceed to root cause analysis"
            if "CONNECTED" in classification
            else "File as independent complaint"
        ),
    }

    return {
        "classification": classification,
        "issue_types": issue_types,
        "reasoning": reasoning,
        "confidence": confidence,
        "agent_log": agent_log,
        "autonomous_checks": autonomous_checks,
        "handoff": handoff_record,
    }


def _calculate_detection_confidence(
    classification: str, report_count: int, type_count: int,
) -> float:
    """Calculate confidence score for the detection classification."""
    if classification == "HIGH_CONFIDENCE_CONNECTED_INCIDENT":
        return min(0.75 + report_count * 0.02 + type_count * 0.03, 0.95)
    elif classification == "POSSIBLE_CONNECTED_INCIDENT":
        return min(0.55 + report_count * 0.03, 0.80)
    elif classification == "DUPLICATE_REPORTS":
        return min(0.70 + report_count * 0.05, 0.92)
    else:
        return 0.50
