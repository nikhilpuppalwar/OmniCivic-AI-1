"""
OmniCivic AI -- Unified Report Creation Service
Single creation path used by both POST /reports and POST /voice/complaints.
"""

import json
import logging
import os
import re
import secrets
from datetime import datetime, timezone, timedelta
from typing import Any, Optional

from fastapi import HTTPException

from db import reports_col

logger = logging.getLogger("omnicivic.report_service")
IST = timezone(timedelta(hours=5, minutes=30))


def _now_ist() -> str:
    return datetime.now(IST).isoformat()


async def _next_report_num() -> int:
    col = reports_col()
    pipeline = [
        {"$project": {"num": {"$toInt": {"$arrayElemAt": [{"$split": ["$report_id", "-"]}, -1]}}}},
        {"$group": {"_id": None, "max_num": {"$max": "$num"}}},
    ]
    result = await col.aggregate(pipeline).to_list(1)
    return (result[0]["max_num"] + 1) if result else 1051


def validate_phone_if_present(phone: str) -> None:
    if not phone:
        return
    clean = re.sub(r"[\s\-\+\(\)]", "", phone)
    if not clean.isdigit() or len(clean) < 7 or len(clean) > 15:
        raise HTTPException(
            status_code=422,
            detail="Please enter a valid contact phone number (7-15 digits) or leave it blank.",
        )


async def create_and_analyze_report(
    *,
    description: str = "",
    transcript: str = "",
    interpretation: Optional[dict] = None,
    source: str = "text",
    language: str = "en-IN",
    stt_engine: str = "",
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    location_name: str = "",
    location_precision: str = "exact",
    ward: str = "",
    citizen_name: str = "",
    phone: str = "",
    image_filename: str = "",
    duration_text: str = "",
    issue_type: str = "",
    field_provenance: Optional[dict] = None,
    user: Optional[dict] = None,
    run_pipeline: bool = True,
) -> dict:
    """
    Create a civic complaint report (with or without a photo) and run the analysis pipeline.
    """
    desc_clean = (description or "").strip()[:2000]
    trans_clean = (transcript or "").strip()[:2000]

    if not desc_clean and not trans_clean:
        raise HTTPException(
            status_code=422,
            detail="Please describe the issue or record a voice complaint.",
        )

    final_description = desc_clean or trans_clean
    precision = (location_precision or "exact").lower().strip()
    if precision not in ("exact", "approximate", "unknown"):
        precision = "approximate"

    if precision != "unknown" and (latitude is None or longitude is None):
        raise HTTPException(
            status_code=422,
            detail="Location coordinates are required unless location_precision is 'unknown'.",
        )

    clean_name = (citizen_name or "").strip()[:120]
    clean_phone = (phone or "").strip()[:25]
    validate_phone_if_present(clean_phone)

    num = await _next_report_num()
    report_id = f"CIV-2026-{num}"
    citizen_report_id = f"MA-2026-{num}"
    tracking_token = secrets.token_urlsafe(16)

    final_lat = float(latitude) if latitude is not None else 19.0760
    final_lon = float(longitude) if longitude is not None else 72.8777
    final_address = (location_name or "").strip() or (
        "Location not specified by citizen" if precision == "unknown" else "Unknown Location"
    )

    report: dict[str, Any] = {
        "report_id": report_id,
        "citizen_report_id": citizen_report_id,
        "tracking_token": tracking_token,
        "linked_to_user": user["id"] if user else None,
        "source": source,
        "language": language,
        "stt_engine": stt_engine,
        "transcript": trans_clean,
        "interpretation": interpretation,
        "duration_text": (duration_text or "").strip()[:100],
        "citizen_selected_issue": (issue_type or "").strip()[:60],
        "field_provenance": field_provenance or {},
        "location_precision": precision,
        "location_approximate": precision != "exact",
        "timestamp": _now_ist(),
        "citizen_name": clean_name,
        "phone": clean_phone,
        "location": {
            "latitude": final_lat,
            "longitude": final_lon,
            "address": final_address,
            "ward": ward,
            "precision": precision,
        },
        "description": final_description,
        "image_filename": image_filename,
        "status": "SUBMITTED",
        "linked_incident_id": None,
        "ward": ward,
        "scenario_id": None,
    }

    await reports_col().insert_one(report)

    clustered = False
    incident_id = None
    cluster_count = 1
    if run_pipeline:
        try:
            from agents.orchestrator import run_full_pipeline
            result = await run_full_pipeline(report)
            incident_id = result.get("incident_id")
            det = result.get("stages", {}).get("incident_detection", {}).get("result", {})
            cluster_count = det.get("report_count", 1) or 1
            clustered = cluster_count > 1
        except Exception as exc:
            logger.warning("Pipeline execution deferred (%s): %s", type(exc).__name__, exc)

    simulated_voice_text = (
        "Aapki complaint register ho gayi hai. Humne is area mein milti-julti reports dekhi hain."
        if clustered
        else "Aapki complaint register ho gayi hai. Officers jald hi iski jaanch karenge."
    )

    return {
        "report_id": report_id,
        "citizen_report_id": citizen_report_id,
        "tracking_token": tracking_token,
        "status": "SUBMITTED",
        "clustered": clustered,
        "cluster_count": cluster_count,
        "incident_id": incident_id,
        "location_precision": precision,
        "location_approximate": precision != "exact",
        "simulated_voice_update": simulated_voice_text,
        "simulated_notice": "Simulated update — no real phone call or SMS was sent.",
        "message": f"Report {citizen_report_id} submitted successfully.",
        "timestamp": report["timestamp"],
    }
