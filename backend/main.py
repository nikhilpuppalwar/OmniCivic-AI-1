"""
OmniCivic AI -- FastAPI Backend
Autonomous Civic Incident Intelligence System

"Different complaints. One hidden signal."
"""

import json
import os
import asyncio
import shutil
from contextlib import asynccontextmanager
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Header, Depends, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from db import (
    reports_col, incidents_col, agent_logs_col,
    memories_col, perception_lookup_col, scenarios_col,
    close_client,
)

# ── Paths ────────────────────────────────────────────────────────────────────

import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

DATA_DIR = os.path.join(BASE_DIR, "data")
SEED_IMAGES_DIR = os.path.join(BASE_DIR, "seed_images")
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")

os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(SEED_IMAGES_DIR, exist_ok=True)

_DEFAULT_DEV = "false" if os.getenv("APP_ENV", "development").lower() == "production" else "true"
ENABLE_DEV_ENDPOINTS = os.getenv("ENABLE_DEV_ENDPOINTS", _DEFAULT_DEV).lower() in ("true", "1", "yes")


def require_dev_endpoints():
    if not ENABLE_DEV_ENDPOINTS:
        raise HTTPException(
            status_code=403,
            detail="Development endpoints are disabled in this environment (ENABLE_DEV_ENDPOINTS=false)."
        )

# ── IST timezone helper ─────────────────────────────────────────────────────

IST = timezone(timedelta(hours=5, minutes=30))


def now_ist() -> str:
    return datetime.now(IST).isoformat()


# ── MongoDB async helpers ─────────────────────────────────────────────────────

async def _next_report_id() -> str:
    """Generate next CIV-2026-XXXX report ID from MongoDB."""
    col = reports_col()
    pipeline = [
        {"$project": {"num": {"$toInt": {"$arrayElemAt": [{"$split": ["$report_id", "-"]}, -1]}}}},
        {"$group": {"_id": None, "max_num": {"$max": "$num"}}},
    ]
    result = await col.aggregate(pipeline).to_list(1)
    max_num = result[0]["max_num"] if result else 1050
    return f"CIV-2026-{max_num + 1}"


async def _next_incident_id() -> str:
    """Generate next INC-2026-XXX incident ID from MongoDB."""
    col = incidents_col()
    pipeline = [
        {"$project": {"num": {"$toInt": {"$arrayElemAt": [{"$split": ["$incident_id", "-"]}, -1]}}}},
        {"$group": {"_id": None, "max_num": {"$max": "$num"}}},
    ]
    result = await col.aggregate(pipeline).to_list(1)
    max_num = result[0]["max_num"] if result else 0
    return f"INC-2026-{max_num + 1:03d}"


async def _append_agent_log(entry: dict):
    """Insert a single agent log entry into MongoDB."""
    await agent_logs_col().insert_one(entry)


async def _load_perception_lookup() -> dict:
    """Load the entire perception lookup as a dict keyed by filename."""
    docs = await perception_lookup_col().find({}, {"_id": 0}).to_list(None)
    return {d["filename"]: d for d in docs}


async def _load_scenarios() -> list:
    """Load all scenario documents."""
    return await scenarios_col().find({}, {"_id": 0}).to_list(None)


# ── FastAPI app ──────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(application: FastAPI):
    """Startup / shutdown lifecycle."""
    import logging as _logging
    _logger = _logging.getLogger("omnicivic.startup")

    # Production safety checks
    app_env = os.getenv("APP_ENV", "development").lower()
    auth_mode = os.getenv("AUTH_MODE", "enforced").lower()
    if app_env == "production":
        jwt_secret = os.getenv("JWT_SECRET", "")
        if not jwt_secret or len(jwt_secret) < 32:
            raise RuntimeError(
                "FATAL: JWT_SECRET must be at least 32 characters in production."
            )
        if auth_mode == "off":
            raise RuntimeError("FATAL: AUTH_MODE=off is not permitted in production.")
    elif auth_mode == "off":
        _logger.warning(
            "⚠️  AUTH_MODE=off — all authentication checks bypassed (development only)."
        )

    # Ensure MongoDB indexes & auth bootstrap on startup (gracefully degrade if unreachable)
    try:
        await reports_col().create_index("report_id", unique=True)
        await reports_col().create_index("ward")
        await reports_col().create_index("status")
        await incidents_col().create_index("incident_id", unique=True)
        await incidents_col().create_index("status")
        await agent_logs_col().create_index("timestamp")
        await memories_col().create_index("incident_id", unique=True)

        from auth.service import ensure_indexes, bootstrap_admin, seed_demo_accounts
        await ensure_indexes()
        await bootstrap_admin()
        await seed_demo_accounts()
    except Exception as db_exc:
        _logger.error(
            "MongoDB startup initialization failed (%s): %s. "
            "If using MongoDB Atlas, ensure 0.0.0.0/0 is allowed in Network Access.",
            type(db_exc).__name__,
            db_exc,
        )

    yield
    await close_client()


app = FastAPI(
    title="OmniCivic AI",
    description="Autonomous Civic Incident Intelligence System",
    version="1.0.0",
    lifespan=lifespan,
)

from fastapi.responses import JSONResponse
from fastapi import Request as _FastAPIRequest

@app.exception_handler(Exception)
async def _global_exception_handler(request: _FastAPIRequest, exc: Exception):
    import logging as _log
    _log.getLogger("omnicivic.error").exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})

# ── CORS ─────────────────────────────────────────────────────────────────────
_allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "")
_allowed_origin_regex = os.getenv("ALLOWED_ORIGIN_REGEX") or None
_allowed_origins = (
    [o.strip() for o in _allowed_origins_env.split(",") if o.strip()]
    if _allowed_origins_env
    else [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
)
# In development with no env var, also allow all (permissive)
if not _allowed_origins_env and os.getenv("APP_ENV", "development").lower() != "production":
    _allowed_origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_origin_regex=_allowed_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*", "Authorization", "X-Operator-Token"],
)

# ── Auth & Voice routers ──────────────────────────────────────────────────────
from auth.router import router as auth_router, admin_router
from voice.router import router as voice_router
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(voice_router)

# Serve seed images with extension fallback (.jpg -> .png)
from fastapi.responses import FileResponse

@app.get("/seed-images/{filename}")
async def serve_seed_image(filename: str):
    """Serve a seed image, trying .png fallback if .jpg not found."""
    path = os.path.join(SEED_IMAGES_DIR, filename)
    if os.path.exists(path):
        return FileResponse(path)
    # Try alternate extension
    base, ext = os.path.splitext(filename)
    if ext.lower() == ".jpg":
        alt_path = os.path.join(SEED_IMAGES_DIR, base + ".png")
        if os.path.exists(alt_path):
            return FileResponse(alt_path)
    elif ext.lower() == ".png":
        alt_path = os.path.join(SEED_IMAGES_DIR, base + ".jpg")
        if os.path.exists(alt_path):
            return FileResponse(alt_path)
    raise HTTPException(status_code=404, detail=f"Image {filename} not found")

app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

# ── Auth dependencies (imported here for route guards) ────────────────────────
from auth.dependencies import (
    current_user as _current_user,
    optional_user as _optional_user,
    require_roles as _require_roles,
    require_officer,
    require_admin,
    require_real_admin,
    require_field_or_above,
)
from auth.permissions import Role as _Role


# ── Request/Response models ─────────────────────────────────────────────────

class SubmitReportRequest(BaseModel):
    citizen_name: str = "Anonymous"
    phone: str = ""
    latitude: float
    longitude: float
    address: str = ""
    ward: str = ""
    description: str
    image_filename: str = ""


class ResolutionSubmission(BaseModel):
    after_photo: str
    after_latitude: float
    after_longitude: float
    notes: str = ""


class AdvanceDemoTimeRequest(BaseModel):
    hours: int = 72  # Default: 3 days


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Reports
# ══════════════════════════════════════════════════════════════════════════════

# Ensure uploads directory for reports exists
REPORTS_UPLOADS_DIR = os.path.join(UPLOADS_DIR, "reports")
os.makedirs(REPORTS_UPLOADS_DIR, exist_ok=True)

@app.post("/reports")
async def submit_report(
    image: Optional[UploadFile] = File(None),
    description: str = Form(""),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    location_name: str = Form(""),
    location_precision: str = Form("exact"),
    citizen_name: str = Form(""),
    phone: str = Form(""),
    ward: str = Form(""),
    image_filename: Optional[str] = Form(None),
    transcript: str = Form(""),
    interpretation: Optional[str] = Form(None),
    source: str = Form("text"),
    language: str = Form("en-IN"),
    stt_engine: str = Form(""),
    duration_text: str = Form(""),
    issue_type: str = Form(""),
    field_provenance: Optional[str] = Form(None),
    user: Optional[dict] = Depends(_optional_user),
):
    """Unified civic complaint creation endpoint (voice, text, and/or optional photo)."""
    from services.report_service import create_and_analyze_report

    saved_filename = ""
    if image is not None and image.filename:
        content_type = image.content_type
        if content_type not in ["image/jpeg", "image/png", "image/webp"]:
            raise HTTPException(
                status_code=400,
                detail="Unsupported file format. Only JPG, PNG, and WEBP are allowed.",
            )
        ext = ".jpg"
        if content_type == "image/png":
            ext = ".png"
        elif content_type == "image/webp":
            ext = ".webp"
        import uuid
        unique_id = uuid.uuid4().hex[:8]
        saved_filename = f"report_{unique_id}{ext}"
        file_path = os.path.join(REPORTS_UPLOADS_DIR, saved_filename)
        try:
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(image.file, buffer)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to save uploaded image: {e}")
    elif image_filename:
        saved_filename = image_filename

    interp_obj = None
    if interpretation:
        try:
            interp_obj = json.loads(interpretation)
        except Exception:
            interp_obj = None

    prov_obj = None
    if field_provenance:
        try:
            prov_obj = json.loads(field_provenance)
        except Exception:
            prov_obj = None

    final_source = source
    if saved_filename and source == "text":
        final_source = "photo"

    return await create_and_analyze_report(
        description=description,
        transcript=transcript,
        interpretation=interp_obj,
        source=final_source,
        language=language,
        stt_engine=stt_engine,
        latitude=latitude,
        longitude=longitude,
        location_name=location_name,
        location_precision=location_precision,
        ward=ward,
        citizen_name=citizen_name,
        phone=phone,
        image_filename=saved_filename,
        duration_text=duration_text,
        issue_type=issue_type,
        field_provenance=prov_obj,
        user=user,
    )


@app.get("/reports/mine")
async def list_my_reports(user: dict = Depends(_current_user)):
    """List reports submitted by the currently authenticated user."""
    reports = await reports_col().find(
        {"linked_to_user": user["id"]},
        {"_id": 0},
    ).to_list(None)
    return {"reports": reports, "total": len(reports)}


@app.get("/reports", dependencies=[Depends(require_officer())])
async def list_reports(ward: Optional[str] = None, status: Optional[str] = None):
    """List all reports, optionally filtered by ward or status."""
    query: dict = {}
    if ward:
        query["ward"] = ward
    if status:
        query["status"] = status
    reports = await reports_col().find(query, {"_id": 0}).to_list(None)
    return {"reports": reports, "total": len(reports)}


@app.get("/reports/{report_id}")
async def get_report(
    report_id: str,
    token: Optional[str] = None,
    user: Optional[dict] = Depends(_optional_user),
):
    """
    Get a single report by ID.
    - Officer / Admin: full access.
    - Field Officer: reduced fields (no citizen_name or phone).
    - Citizen / Guest: must either own the report (linked_to_user == user.id)
      or provide the matching tracking token (?token=...). Otherwise 404.
    """
    doc = await reports_col().find_one({"report_id": report_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail=f"Report {report_id} not found")

    role = user.get("role") if user else "GUEST"

    if role in ("OFFICER", "ADMIN"):
        return doc

    if role == "FIELD_OFFICER":
        return {k: v for k, v in doc.items() if k not in ("citizen_name", "phone", "tracking_token")}

    # GUEST or CITIZEN
    is_owner = bool(user and doc.get("linked_to_user") and doc.get("linked_to_user") == user.get("id"))
    token_matches = bool(token and doc.get("tracking_token") and token == doc.get("tracking_token"))
    if not (is_owner or token_matches):
        raise HTTPException(status_code=404, detail=f"Report {report_id} not found")

    # Return without tracking_token unless owner
    if is_owner:
        return doc
    return {k: v for k, v in doc.items() if k not in ("citizen_name", "phone", "tracking_token")}


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Analysis (Perception + Clustering + Incident Detection)
# ══════════════════════════════════════════════════════════════════════════════

@app.post("/analyze/{report_id}", dependencies=[Depends(require_officer())])
async def analyze_report(report_id: str):
    """
    Run the full agent pipeline on a report:
    Perception -> Clustering -> Incident Detection -> Root Cause -> Impact -> Response
    """
    from agents.orchestrator import run_full_pipeline

    report = await reports_col().find_one({"report_id": report_id}, {"_id": 0})
    if not report:
        raise HTTPException(status_code=404, detail=f"Report {report_id} not found")

    try:
        result = await run_full_pipeline(report)
        return result
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(e).__name__}: {str(e)}")


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Incidents
# ══════════════════════════════════════════════════════════════════════════════

def _reduce_incident_for_field_officer(inc: dict) -> dict:
    """Return reduced incident fields for field officers (no citizen PII or internal logs)."""
    return {
        "incident_id": inc.get("incident_id"),
        "status": inc.get("status"),
        "classification": inc.get("classification"),
        "assigned_to": inc.get("assigned_to"),
        "cluster": inc.get("cluster"),
        "impact_score": inc.get("impact_score"),
        "response_plan": inc.get("response_plan"),
        "resolution": inc.get("resolution"),
        "sla": inc.get("sla"),
        "created_at": inc.get("created_at"),
        "updated_at": inc.get("updated_at"),
    }


@app.get("/incidents")
async def list_incidents(user: dict = Depends(require_field_or_above())):
    """List incidents. Field officers see only incidents assigned to them with reduced fields."""
    query: dict = {}
    if user.get("role") == "FIELD_OFFICER":
        query["assigned_to"] = user.get("id")
    incidents = await incidents_col().find(query, {"_id": 0}).to_list(None)
    if user.get("role") == "FIELD_OFFICER":
        incidents = [_reduce_incident_for_field_officer(i) for i in incidents]
    return {"incidents": incidents, "total": len(incidents)}


@app.get("/incidents/{incident_id}")
async def get_incident(incident_id: str, user: dict = Depends(require_field_or_above())):
    """Get a single incident by ID."""
    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    if user.get("role") == "FIELD_OFFICER":
        if inc.get("assigned_to") != user.get("id"):
            raise HTTPException(status_code=403, detail="This incident is not assigned to you.")
        return _reduce_incident_for_field_officer(inc)
    return inc


@app.post("/incidents/{incident_id}/analyze", dependencies=[Depends(require_officer())])
async def analyze_incident(incident_id: str):
    """Re-run analysis on an existing incident."""
    from agents.orchestrator import analyze_existing_incident

    incident = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not incident:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")

    result = await analyze_existing_incident(incident)
    return result


@app.get("/incidents/{incident_id}/impact", dependencies=[Depends(require_field_or_above())])
async def get_incident_impact(incident_id: str):
    """Get impact score for an incident."""
    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    return inc.get("impact_score", {})


@app.get("/incidents/{incident_id}/response-plan", dependencies=[Depends(require_field_or_above())])
async def get_response_plan(incident_id: str):
    """Get response plan for an incident."""
    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    return inc.get("response_plan", {})


class ApprovePlanRequest(BaseModel):
    assigned_to: Optional[str] = None


@app.post("/incidents/{incident_id}/approve-plan")
async def approve_response_plan(
    incident_id: str,
    req: Optional[ApprovePlanRequest] = Body(default=None),
    acting_user: dict = Depends(require_officer()),
):
    """Human-in-the-loop: Approve a response plan and optionally assign a field officer."""
    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")

    if not inc.get("response_plan", {}).get("steps"):
        raise HTTPException(status_code=400, detail="No response plan to approve")

    approved_at = now_ist()
    approver_name = acting_user.get("name", "Authority Officer")
    approver_id = acting_user.get("id", "unknown")
    update_doc = {
        "response_plan.approved": True,
        "response_plan.approved_by": approver_name,
        "response_plan.approved_by_id": approver_id,
        "response_plan.approved_at": approved_at,
        "status": "ACTION_IN_PROGRESS",
        "updated_at": approved_at,
    }
    if req and req.assigned_to:
        update_doc["assigned_to"] = req.assigned_to

    await incidents_col().update_one(
        {"incident_id": incident_id},
        {"$set": update_doc},
    )
    await _append_agent_log({
        "timestamp": approved_at,
        "agent": "HUMAN_AUTHORITY",
        "message": f"Response plan for {incident_id} approved by {approver_name} ({approver_id}).",
        "decision": "PLAN_APPROVED",
        "evidence_used": ["Human review of multi-department response plan"],
        "confidence": 1.0,
        "recommended_action": "Proceed with plan execution",
    })
    return {
        "incident_id": incident_id,
        "status": "ACTION_IN_PROGRESS",
        "message": "Response plan approved. Departments notified.",
        "approved_at": approved_at,
        "approved_by": approver_name,
        "assigned_to": update_doc.get("assigned_to", inc.get("assigned_to")),
    }


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Resolution
# ══════════════════════════════════════════════════════════════════════════════

@app.post("/incidents/{incident_id}/resolution")
async def submit_resolution(
    incident_id: str,
    req: ResolutionSubmission,
    acting_user: dict = Depends(require_field_or_above()),
):
    """Submit resolution evidence (after photo + GPS)."""
    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")

    if acting_user.get("role") == "FIELD_OFFICER" and inc.get("assigned_to") != acting_user.get("id"):
        raise HTTPException(status_code=403, detail="This incident is not assigned to you.")

    submitted_at = now_ist()
    resolution = {
        "before_photo": inc.get("resolution", {}).get("before_photo", ""),
        "after_photo": req.after_photo,
        "before_gps": None,
        "after_gps": {
            "latitude": req.after_latitude,
            "longitude": req.after_longitude,
        },
        "submitted_at": submitted_at,
        "submitted_by": acting_user.get("name", "Field Officer"),
        "submitted_by_id": acting_user.get("id"),
        "verification_result": "PENDING",
        "verification_details": "",
        "confidence": 0.0,
        "verified_by_agent": False,
    }
    await incidents_col().update_one(
        {"incident_id": incident_id},
        {"$set": {"resolution": resolution, "status": "RESOLUTION_REVIEW", "updated_at": submitted_at}},
    )
    return {
        "incident_id": incident_id,
        "status": "RESOLUTION_REVIEW",
        "message": "Resolution evidence submitted. Awaiting verification.",
    }


@app.post("/incidents/{incident_id}/verify-resolution")
async def verify_resolution(
    incident_id: str,
    acting_user: dict = Depends(require_field_or_above()),
):
    """Run the Resolution Verification Agent on submitted evidence."""
    from agents.verification import verify_resolution as run_verification

    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    if acting_user.get("role") == "FIELD_OFFICER" and inc.get("assigned_to") != acting_user.get("id"):
        raise HTTPException(status_code=403, detail="This incident is not assigned to you.")
    if not inc.get("resolution", {}).get("after_photo"):
        raise HTTPException(status_code=400, detail="No resolution evidence submitted yet")

    result = await run_verification(inc)

    verified_at = now_ist()
    update_fields = {
        "resolution.verification_result": result["verification_result"],
        "resolution.verification_details": result["verification_details"],
        "resolution.confidence": result["confidence"],
        "resolution.verified_by_agent": True,
        "updated_at": verified_at,
    }

    if result["verification_result"] == "RESOLUTION_VERIFIED":
        update_fields["status"] = "RESOLVED"
        update_fields["impact_score.priority"] = "LOW"
        # Reload the full incident doc to pass to memory service
        inc_updated = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
        from services.memory_service import record_incident_resolution_memory
        await record_incident_resolution_memory(
            inc_updated or inc,
            outcome="resolved",
            operator_notes="Resolution verified with compliant visual evidence and GPS coordinates."
        )
    elif result["verification_result"] == "LOCATION_MISMATCH":
        update_fields["status"] = "AWAITING_RESOLUTION_EVIDENCE"
    elif result["verification_result"] == "POSSIBLE_FAILED_RESOLUTION":
        update_fields["status"] = "REOPENED"
        inc_updated = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
        from services.memory_service import record_incident_resolution_memory
        await record_incident_resolution_memory(
            inc_updated or inc,
            outcome="reopened",
            operator_notes="Resolution verification failed; incident reopened for remedial action."
        )

    await incidents_col().update_one({"incident_id": incident_id}, {"$set": update_fields})
    return result


@app.post("/dev/reset-demo", dependencies=[Depends(require_real_admin())])
async def reset_demo_full():
    """Development / Real-Admin helper: resets all MongoDB collections to initial seed state."""
    require_dev_endpoints()
    from scripts.seed_data import generate_seed_data
    await generate_seed_data()
    return {"status": "ok", "message": "Demo data and memory reset successfully to initial state."}


@app.get("/users/field-officers", dependencies=[Depends(require_officer())])
async def list_field_officers():
    """List active field officers for incident assignment picker."""
    from db import get_db
    docs = await get_db()["users"].find(
        {"role": "FIELD_OFFICER", "is_active": {"$ne": False}},
        {"_id": 0, "id": 1, "name": 1, "email": 1, "department": 1, "ward": 1},
    ).to_list(None)
    return {"field_officers": docs}


@app.get("/api/settings/autonomy-policy")
async def get_autonomy_policy():
    """Retrieve the calibrated autonomy policy and escalation triggers."""
    policy_path = os.path.join(BASE_DIR, "config", "autonomy_policy.json")
    if os.path.exists(policy_path):
        with open(policy_path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"policy_name": "Default Policy", "autonomous_actions": [], "human_required_actions": [], "escalation_triggers": []}


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Escalation & Demo
# ══════════════════════════════════════════════════════════════════════════════

@app.post("/incidents/{incident_id}/advance-demo-time")
async def advance_demo_time(
    incident_id: str,
    req: AdvanceDemoTimeRequest,
    acting_user: dict = Depends(require_officer()),
):
    """Advance demo time to trigger escalation (Officer or Real Admin; blocked for Read-Only Demo Admin)."""
    if acting_user.get("role") == "ADMIN" and (
        acting_user.get("is_demo") or str(acting_user.get("email", "")).endswith("@omnicivic.demo")
    ):
        raise HTTPException(
            status_code=403,
            detail="Read-only demo account: administrative mutations are disabled.",
        )
    from agents.escalation import check_escalation

    inc = await incidents_col().find_one({"incident_id": incident_id}, {"_id": 0})
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")

    result = await check_escalation(inc, advance_hours=req.hours)
    await incidents_col().update_one(
        {"incident_id": incident_id},
        {"$set": {"status": result["new_status"], "sla": result["sla"], "updated_at": now_ist()}},
    )
    return result


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Agent Logs & Dashboard
# ══════════════════════════════════════════════════════════════════════════════

@app.get("/agent-logs", dependencies=[Depends(require_officer())])
async def get_agent_logs(incident_id: Optional[str] = None, agent: Optional[str] = None):
    """Get agent execution logs, optionally filtered."""
    query: dict = {}
    if incident_id:
        query["message"] = {"$regex": incident_id}
    if agent:
        query["agent"] = agent
    logs = await agent_logs_col().find(query, {"_id": 0}).to_list(None)
    return {"logs": logs, "total": len(logs)}


@app.get("/dashboard/stats")
async def get_dashboard_stats():
    """Get dashboard statistics."""
    active_statuses = ["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "ACTION_IN_PROGRESS",
                       "AWAITING_RESOLUTION_EVIDENCE", "RESOLUTION_REVIEW"]

    total_reports, total_incidents, active, critical, resolved, reopened, escalated = await asyncio.gather(
        reports_col().count_documents({}),
        incidents_col().count_documents({}),
        incidents_col().count_documents({"status": {"$in": active_statuses}}),
        incidents_col().count_documents({"impact_score.priority": "CRITICAL"}),
        incidents_col().count_documents({"status": "RESOLVED"}),
        incidents_col().count_documents({"status": "REOPENED"}),
        incidents_col().count_documents({"status": "ESCALATED"}),
    )

    return {
        "total_reports": total_reports,
        "total_incidents": total_incidents,
        "active_incidents": active,
        "critical_incidents": critical,
        "resolved_incidents": resolved,
        "reopened_incidents": reopened,
        "escalated_incidents": escalated,
    }


# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: Dev/Demo tools
# ══════════════════════════════════════════════════════════════════════════════


@app.get("/dev/scenarios")
async def get_scenarios():
    """Get demo scenario metadata."""
    require_dev_endpoints()
    scenarios = await scenarios_col().find({}, {"_id": 0}).to_list(None)
    return {"scenarios": scenarios}


@app.get("/dev/seed-images")
async def list_seed_images():
    """List available seed images for the demo."""
    require_dev_endpoints()
    if not os.path.exists(SEED_IMAGES_DIR):
        return {"images": []}
    images = [f for f in os.listdir(SEED_IMAGES_DIR)
              if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp'))]
    return {"images": sorted(images)}


@app.get("/dev/perception-lookup")
async def get_perception_lookup():
    """Get the perception lookup table (for demo transparency)."""
    require_dev_endpoints()
    lookup = await _load_perception_lookup()
    return lookup


@app.get("/geocode")
@app.get("/api/geocode")
async def geocode_query(q: str = ""):
    """Free geocoding proxy using OpenStreetMap Nominatim with rate-limiting, caching, and offline fallback."""
    from services.external_tools import geocode_address
    results = await geocode_address(q)
    return {"query": q, "results": results, "count": len(results)}


# ══════════════════════════════════════════════════════════════════════════════
# Health check
# ══════════════════════════════════════════════════════════════════════════════

# ══════════════════════════════════════════════════════════════════════════════
# ROUTES: LLM Provider & Key Configuration (Operator Authenticated)
# ══════════════════════════════════════════════════════════════════════════════

from services.llm_manager import (
    get_operator_token,
    validate_operator_token,
    get_public_settings_payload,
    save_provider_config,
    set_active_provider,
    delete_provider_config,
    test_llm_connection,
)

# Trigger operator access token banner in terminal on server boot
try:
    get_operator_token()
except Exception as _e:
    pass


def verify_operator_token(x_operator_token: Optional[str] = Header(None, alias="X-Operator-Token")) -> str:
    """
    Authorize requests to /api/settings.
    Primary: ADMIN JWT role (checked before this in the new guards).
    Legacy fallback: X-Operator-Token (enabled when LEGACY_OPERATOR_TOKEN_ENABLED=true).
    """
    legacy_enabled = os.getenv("LEGACY_OPERATOR_TOKEN_ENABLED", "true").lower() in ("true", "1", "yes")
    if legacy_enabled and validate_operator_token(x_operator_token):
        return x_operator_token or ""
    if not legacy_enabled:
        # Only JWT-based admin auth (handled by require_admin dependency on each route)
        return ""
    raise HTTPException(
        status_code=401,
        detail="Unauthorized: Missing or invalid X-Operator-Token header. Check server terminal output or backend/.operator_token.",
    )


async def _require_settings_access(
    user: Optional[dict] = Depends(_optional_user),
    x_operator_token: Optional[str] = Header(None, alias="X-Operator-Token"),
) -> None:
    """Dual-mode settings guard: ADMIN JWT role OR legacy operator token."""
    # Admin JWT
    if user is not None:
        if user.get("role") == "ADMIN":
            return
        raise HTTPException(
            status_code=403,
            detail="You don't have permission to access AI settings.",
        )
    # Legacy operator token fallback (when no JWT provided)
    legacy_enabled = os.getenv("LEGACY_OPERATOR_TOKEN_ENABLED", "true").lower() in ("true", "1", "yes")
    if legacy_enabled and validate_operator_token(x_operator_token):
        return
    raise HTTPException(
        status_code=401,
        detail="Admin authentication required. Use an ADMIN JWT token or the legacy operator token.",
    )


class ProviderConfigRequest(BaseModel):
    provider_id: Optional[str] = None
    provider: Optional[str] = None  # backward-compat
    api_key: Optional[str] = ""
    model: Optional[str] = ""
    base_url: Optional[str] = ""
    temperature: Optional[float] = 0.3
    set_active: Optional[bool] = False


class SetActiveProviderRequest(BaseModel):
    provider_id: str


class LLMTestRequest(BaseModel):
    provider: str
    api_key: Optional[str] = ""
    model: Optional[str] = ""
    base_url: Optional[str] = ""


async def _require_settings_mutation_access(
    user: Optional[dict] = Depends(_optional_user),
    x_operator_token: Optional[str] = Header(None, alias="X-Operator-Token"),
) -> None:
    """Settings write guard: Real ADMIN JWT role OR legacy operator token (blocks read-only demo admin)."""
    if user is not None:
        if user.get("role") != "ADMIN":
            raise HTTPException(
                status_code=403,
                detail="You don't have permission to modify AI settings.",
            )
        if user.get("is_demo") or str(user.get("email", "")).endswith("@omnicivic.demo"):
            raise HTTPException(
                status_code=403,
                detail="Read-only demo account: AI settings cannot be modified.",
            )
        return
    legacy_enabled = os.getenv("LEGACY_OPERATOR_TOKEN_ENABLED", "true").lower() in ("true", "1", "yes")
    if legacy_enabled and validate_operator_token(x_operator_token):
        return
    raise HTTPException(
        status_code=401,
        detail="Admin authentication required.",
    )


@app.get("/api/settings/dev-token")
async def get_dev_token():
    """Development helper: returns the active local operator access token for 1-click UI authorization."""
    require_dev_endpoints()
    return {"token": get_operator_token()}


@app.get("/api/settings")
async def get_settings(_auth: None = Depends(_require_settings_access)):
    """Retrieve multi-provider configurations and active provider indicator."""
    return get_public_settings_payload()


@app.post("/api/settings")
async def update_settings(req: ProviderConfigRequest, _auth: None = Depends(_require_settings_mutation_access)):
    """Save or update a provider config with masked-value overwrite protection and empty-field clearing."""
    pid = (req.provider_id or req.provider or "mock").lower().strip()
    payload = await save_provider_config(
        provider_id=pid,
        api_key=req.api_key or "",
        model=req.model or "",
        temperature=req.temperature if req.temperature is not None else 0.3,
        base_url=req.base_url or "",
        set_active=bool(req.set_active),
    )
    return {"message": f"Configuration for provider '{pid}' saved successfully.", "settings": payload}


@app.post("/api/settings/set-active")
async def set_active(req: SetActiveProviderRequest, _auth: None = Depends(_require_settings_mutation_access)):
    """Switch active LLM provider without altering stored credentials."""
    pid = req.provider_id.lower().strip()
    payload = await set_active_provider(pid)
    return {"message": f"Active LLM provider set to '{pid}'.", "settings": payload}


@app.delete("/api/settings/provider/{provider_id}")
async def delete_provider(provider_id: str, _auth: None = Depends(_require_settings_mutation_access)):
    """Remove stored credentials for a provider. Rejects mock; auto-resets active provider to mock if active."""
    try:
        payload = await delete_provider_config(provider_id)
        return {"message": f"Provider '{provider_id}' deleted successfully.", "settings": payload}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as ex:
        raise HTTPException(status_code=500, detail=f"Failed to delete provider '{provider_id}': {str(ex)}")


@app.post("/api/settings/test")
async def test_settings(req: LLMTestRequest, _auth: None = Depends(_require_settings_mutation_access)):
    """Lightweight 10s ping diagnostic test. Leaves active_provider unchanged."""
    result = await test_llm_connection(
        provider=req.provider,
        api_key=req.api_key or "",
        model=req.model or "",
        base_url=req.base_url or "",
    )
    return result


@app.get("/")
async def root():

    return {
        "name": "OmniCivic AI",
        "tagline": "Different complaints. One hidden signal.",
        "version": "1.0.0",
        "status": "running",
    }


@app.get("/health")
async def health():
    mode = os.getenv("APP_ENV", "development").lower()
    storage = "mongodb" if os.getenv("MONGODB_URI") else "mongodb_local"
    return {
        "status": "ok",
        "mode": mode,
        "storage": storage,
        "version": "1.0.0",
        "timestamp": now_ist(),
    }
