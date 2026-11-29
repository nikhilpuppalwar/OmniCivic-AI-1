"""
OmniCivic AI -- Production Smoke Test Script
Usage: python scripts/smoke_prod.py <BASE_API_URL> <FRONTEND_URL>
Example: python scripts/smoke_prod.py https://omnicivic-api.onrender.com https://omnicivic.vercel.app
"""

import sys
import httpx


def check(name: str, ok: bool, detail: str = ""):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))
    return ok


def main():
    if len(sys.argv) < 3:
        print("Usage: python scripts/smoke_prod.py <BASE_API_URL> <FRONTEND_URL>")
        sys.exit(2)

    api = sys.argv[1].rstrip("/")
    frontend = sys.argv[2].rstrip("/")
    all_ok = True

    with httpx.Client(timeout=30.0) as client:
        # 1. /health
        r = client.get(f"{api}/health")
        all_ok &= check("GET /health", r.status_code == 200 and r.json().get("status") == "ok", f"status={r.status_code}")

        # 2. CORS preflight from frontend origin
        pre = client.options(
            f"{api}/dashboard/stats",
            headers={
                "Origin": frontend,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization",
            },
        )
        allow_origin = pre.headers.get("access-control-allow-origin", "")
        all_ok &= check("CORS preflight", allow_origin in (frontend, "*"), f"allow-origin={allow_origin}")

        # 3. Voice engines
        ve = client.get(f"{api}/voice/engines")
        all_ok &= check("GET /voice/engines", ve.status_code == 200 and "engines" in ve.json())
        if ve.status_code == 200 and not ve.json().get("wispr_available"):
            print("[SKIPPED] Wispr live transcription (WISPR_API_KEY not configured)")

        # 4. Voice interpret
        vi = client.post(f"{api}/voice/interpret", json={
            "transcript": "Chakala signal ke paas pipe se paani beh raha hai",
            "language": "hi-IN",
        })
        all_ok &= check("POST /voice/interpret", vi.status_code == 200 and vi.json().get("issue_type") == "WATER_LEAKAGE")

        # 5. Dashboard stats
        ds = client.get(f"{api}/dashboard/stats")
        all_ok &= check("GET /dashboard/stats", ds.status_code == 200 and "total_reports" in ds.json())

        # 6. Unauthenticated protected route returns 401
        unauth = client.get(f"{api}/incidents")
        all_ok &= check("Unauth GET /incidents -> 401", unauth.status_code == 401, f"got {unauth.status_code}")

        # 7. Demo officer login + /auth/me (if demo accounts enabled)
        dl = client.post(f"{api}/auth/demo-login", json={"role": "officer"})
        if dl.status_code == 200:
            off_tok = dl.json().get("access_token")
            me = client.get(f"{api}/auth/me", headers={"Authorization": f"Bearer {off_tok}"})
            all_ok &= check("Demo Officer /auth/me", me.status_code == 200 and me.json().get("role") == "OFFICER")
        else:
            print(f"[SKIPPED] Demo officer login (status={dl.status_code})")

        # 8. Citizen token gets 403 on officer endpoint
        dc = client.post(f"{api}/auth/demo-login", json={"role": "citizen"})
        if dc.status_code == 200:
            cit_tok = dc.json().get("access_token")
            forb = client.get(f"{api}/incidents", headers={"Authorization": f"Bearer {cit_tok}"})
            all_ok &= check("Citizen GET /incidents -> 403", forb.status_code == 403, f"got {forb.status_code}")

    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
