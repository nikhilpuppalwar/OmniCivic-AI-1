"""
OmniCivic AI -- Permission Map (single source of truth for RBAC)

Roles: GUEST, CITIZEN, FIELD_OFFICER, OFFICER, ADMIN
Every protected endpoint reads from this map.
Both route guards and the table-driven test drive from here.
"""

from enum import Enum
from typing import Set, FrozenSet


class Role(str, Enum):
    GUEST = "GUEST"
    CITIZEN = "CITIZEN"
    FIELD_OFFICER = "FIELD_OFFICER"
    OFFICER = "OFFICER"
    ADMIN = "ADMIN"


# Role hierarchy: a role includes all roles below it
ROLE_HIERARCHY: dict[Role, int] = {
    Role.GUEST: 0,
    Role.CITIZEN: 1,
    Role.FIELD_OFFICER: 2,
    Role.OFFICER: 3,
    Role.ADMIN: 4,
}


def role_gte(user_role: Role, required_role: Role) -> bool:
    """True if user_role is at least as privileged as required_role."""
    return ROLE_HIERARCHY.get(user_role, 0) >= ROLE_HIERARCHY.get(required_role, 0)


# ── Permission Map ────────────────────────────────────────────────────────────
# Maps endpoint "action key" -> frozenset of roles that may access it.
# GUEST means no auth token required (but rate-limited).
# Actions not listed here must fail the table-driven test.

PERMISSIONS: dict[str, FrozenSet[Role]] = {
    # ── Fully public (no token) ───────────────────────────────────────────────
    "GET /health":                       frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /geocode":                      frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /api/geocode":                  frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /dashboard/stats":              frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /seed-images/{filename}":       frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /dev/scenarios":                frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /dev/seed-images":              frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /dev/perception-lookup":        frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /api/settings/autonomy-policy": frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /":                             frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),

    # ── Auth endpoints (public) ───────────────────────────────────────────────
    "POST /auth/signup":                 frozenset({Role.GUEST}),
    "POST /auth/login":                  frozenset({Role.GUEST}),
    "POST /auth/demo-login":             frozenset({Role.GUEST}),

    # ── Auth endpoints (authenticated) ───────────────────────────────────────
    "GET /auth/me":                      frozenset({Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "POST /auth/logout":                 frozenset({Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "POST /auth/change-password":        frozenset({Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "DELETE /auth/me":                   frozenset({Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),

    # ── Citizen / guest complaint filing (rate-limited) ───────────────────────
    "POST /reports":                     frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /voice/engines":                frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "POST /voice/transcribe":            frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "POST /voice/interpret":             frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "POST /voice/complaints":            frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "DELETE /voice/complaints/{report_id}/voice-data": frozenset({Role.GUEST, Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),

    # ── Tracking with token (special: enforced in route, not role-only) ───────
    "GET /reports/mine":                 frozenset({Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /reports/{report_id}":          frozenset({Role.CITIZEN, Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    # (Guest tracking uses tracking token; enforced in the route handler)

    # ── Reports list (officer+) ────────────────────────────────────────────────
    "GET /reports":                      frozenset({Role.OFFICER, Role.ADMIN}),

    # ── Incidents ─────────────────────────────────────────────────────────────
    "GET /incidents":                    frozenset({Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /incidents/{incident_id}":      frozenset({Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /incidents/{incident_id}/impact":         frozenset({Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "GET /incidents/{incident_id}/response-plan":  frozenset({Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),

    # ── Analysis (officer+) ───────────────────────────────────────────────────
    "POST /analyze/{report_id}":                   frozenset({Role.OFFICER, Role.ADMIN}),
    "POST /incidents/{incident_id}/analyze":       frozenset({Role.OFFICER, Role.ADMIN}),

    # ── Approval (officer+) ───────────────────────────────────────────────────
    "POST /incidents/{incident_id}/approve-plan":  frozenset({Role.OFFICER, Role.ADMIN}),

    # ── Resolution (field officer+ or officer+) ────────────────────────────────
    "POST /incidents/{incident_id}/resolution":        frozenset({Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),
    "POST /incidents/{incident_id}/verify-resolution": frozenset({Role.FIELD_OFFICER, Role.OFFICER, Role.ADMIN}),

    # ── Escalation & Admin-only ────────────────────────────────────────────────
    "POST /incidents/{incident_id}/advance-demo-time": frozenset({Role.OFFICER, Role.ADMIN}),
    "POST /dev/reset-demo":                            frozenset({Role.ADMIN}),
    "GET /agent-logs":                                 frozenset({Role.OFFICER, Role.ADMIN}),
    "GET /users/field-officers":                       frozenset({Role.OFFICER, Role.ADMIN}),

    # ── AI Settings (admin only, replaces X-Operator-Token) ───────────────────
    "GET /api/settings":                   frozenset({Role.ADMIN}),
    "POST /api/settings":                  frozenset({Role.ADMIN}),
    "POST /api/settings/set-active":       frozenset({Role.ADMIN}),
    "DELETE /api/settings/provider/{provider_id}": frozenset({Role.ADMIN}),
    "POST /api/settings/test":             frozenset({Role.ADMIN}),
    "GET /api/settings/dev-token":         frozenset({Role.ADMIN}),  # dev only

    # ── Admin user management ──────────────────────────────────────────────────
    "GET /admin/users":                    frozenset({Role.ADMIN}),
    "POST /admin/users":                   frozenset({Role.ADMIN}),
    "PATCH /admin/users/{user_id}":        frozenset({Role.ADMIN}),
}


def is_allowed(action_key: str, role: Role) -> bool:
    """Check if a role is permitted for a given action key."""
    allowed = PERMISSIONS.get(action_key, frozenset())
    return role in allowed


def get_allowed_roles(action_key: str) -> FrozenSet[Role]:
    return PERMISSIONS.get(action_key, frozenset())


def compute_capabilities(user: dict | None) -> dict[str, bool]:
    """
    Single source of truth for UI & API capabilities.
    Demo Admin is read-only; Demo Officer can advance time but not reset demo.
    """
    if not user:
        return {
            "can_view_all_reports": False,
            "can_run_analysis": False,
            "can_approve_plan": False,
            "can_edit_chain": False,
            "can_assign_field_officer": False,
            "can_submit_resolution": False,
            "can_advance_time": False,
            "can_reset_demo": False,
            "can_manage_users": False,
            "can_manage_ai_settings": False,
            "can_view_audit_log": False,
            "read_only": False,
        }

    role_str = user.get("role", "CITIZEN")
    try:
        role = Role(role_str)
    except ValueError:
        role = Role.CITIZEN

    is_demo = bool(user.get("is_demo") or str(user.get("email", "")).endswith("@omnicivic.demo"))
    is_real_admin = (role == Role.ADMIN) and not is_demo

    return {
        "can_view_all_reports": role in PERMISSIONS["GET /reports"],
        "can_run_analysis": role in PERMISSIONS["POST /analyze/{report_id}"],
        "can_approve_plan": role in PERMISSIONS["POST /incidents/{incident_id}/approve-plan"],
        "can_edit_chain": role in PERMISSIONS["POST /incidents/{incident_id}/approve-plan"],
        "can_assign_field_officer": role in PERMISSIONS["GET /users/field-officers"],
        "can_submit_resolution": role in PERMISSIONS["POST /incidents/{incident_id}/resolution"],
        "can_advance_time": (role == Role.OFFICER) or is_real_admin,
        "can_reset_demo": is_real_admin,
        "can_manage_users": is_real_admin,
        "can_manage_ai_settings": is_real_admin,
        "can_view_audit_log": role in PERMISSIONS["GET /agent-logs"],
        "read_only": bool(role == Role.ADMIN and is_demo),
    }
