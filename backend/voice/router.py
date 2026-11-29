"""
OmniCivic AI -- Mohalla Awaaz Voice Router
GET  /voice/engines
POST /voice/transcribe
POST /voice/interpret
POST /voice/complaints
"""

import secrets
import logging
from typing import Optional
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from auth.dependencies import optional_user
from db import reports_col
from voice.engines import get_engine_status, transcribe_with_wispr, WisprError
from voice.interpreter import interpret_transcript, resolve_location_from_gazetteer

logger = logging.getLogger("omnicivic.voice.router")
router = APIRouter(prefix="/voice", tags=["voice"])

IST = timezone(timedelta(hours=5, minutes=30))


def _now_ist() -> str:
    return datetime.now(IST).isoformat()


# ── Models ────────────────────────────────────────────────────────────────────

class TranscribeRequest(BaseModel):
    audio_wav_base64: str
    language: Optional[list[str]] = None


class InterpretRequest(BaseModel):
    transcript: str
    language: str = "hi-IN"


class VoiceComplaintRequest(BaseModel):
    transcript: str
    language: str = "hi-IN"
    follow_up_answer: str = ""
    engine_used: str = "text"
    citizen_name: str = ""
    phone: str = ""
    location_text: str = ""


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/engines")
async def voice_engines():
    """Return available STT engines (never leaks WISPR_API_KEY)."""
    return get_engine_status()


@router.post("/transcribe")
async def voice_transcribe(req: TranscribeRequest):
    """
    Proxy 16 kHz mono PCM WAV audio to Wispr Flow using server-side WISPR_API_KEY.
    Returns stable error codes + fallback="browser" on failure.
    """
    try:
        return await transcribe_with_wispr(
            audio_wav_base64=req.audio_wav_base64,
            language=req.language,
        )
    except WisprError as err:
        status_code = 400 if err.code in ("audio_invalid", "audio_too_large") else 503
        if err.code == "wispr_unauthorized":
            status_code = 502
        elif err.code == "wispr_rate_limited":
            status_code = 429
        elif err.code == "timeout":
            status_code = 504
        return JSONResponse(
            status_code=status_code,
            content={
                "code": err.code,
                "message": err.message,
                "fallback": "browser",
            },
        )


@router.post("/interpret")
async def voice_interpret(req: InterpretRequest):
    """Interpret citizen voice/text transcript into structured civic complaint fields."""
    if len(req.transcript) > 2000:
        raise HTTPException(status_code=400, detail="Transcript exceeds maximum length (2000 characters).")
    return interpret_transcript(req.transcript, req.language)


@router.post("/complaints")
async def file_voice_complaint(
    req: VoiceComplaintRequest,
    user: Optional[dict] = Depends(optional_user),
):
    """Thin alias for POST /reports — delegates to the unified report creation service."""
    from services.report_service import create_and_analyze_report

    combined_text = f"{req.transcript} {req.follow_up_answer}".strip()
    interp = interpret_transcript(combined_text, req.language)

    lat: Optional[float] = None
    lon: Optional[float] = None
    ward = ""
    address = req.location_text or interp.get("location_text") or ""
    precision = "approximate"

    if interp.get("location_coords"):
        lat = interp["location_coords"]["latitude"]
        lon = interp["location_coords"]["longitude"]
        ward = interp["location_coords"]["ward"]
    else:
        gaz = resolve_location_from_gazetteer(req.location_text or combined_text)
        if gaz:
            lat = gaz["latitude"]
            lon = gaz["longitude"]
            ward = gaz["ward"]
            address = f"{gaz['name']}, {gaz['city']}"
        else:
            precision = "unknown"

    return await create_and_analyze_report(
        description=combined_text,
        transcript=req.transcript,
        interpretation=interp,
        source="voice",
        language=req.language,
        stt_engine=req.engine_used,
        latitude=lat,
        longitude=lon,
        location_name=address,
        location_precision=precision,
        ward=ward,
        citizen_name=req.citizen_name,
        phone=req.phone,
        image_filename="",
        duration_text=interp.get("duration_text", ""),
        issue_type=interp.get("issue_type", ""),
        user=user,
    )


@router.delete("/complaints/{report_id}/voice-data")
async def delete_voice_data(
    report_id: str,
    token: Optional[str] = None,
    user: Optional[dict] = Depends(optional_user),
):
    """Remove stored transcript and interpretation for a voice complaint (requires owner or tracking token)."""
    doc = await reports_col().find_one({"report_id": report_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    is_owner = bool(user and doc.get("linked_to_user") and doc.get("linked_to_user") == user.get("id"))
    token_matches = bool(token and doc.get("tracking_token") and token == doc.get("tracking_token"))
    if not (is_owner or token_matches):
        raise HTTPException(status_code=404, detail="Complaint not found.")

    await reports_col().update_one(
        {"report_id": report_id},
        {"$set": {
            "transcript": "[Deleted by citizen]",
            "follow_up_answer": "",
            "interpretation": None,
            "citizen_name": "Deleted User",
            "phone": "",
        }},
    )
    return {"message": "Voice transcript and personal data deleted.", "report_id": report_id}
