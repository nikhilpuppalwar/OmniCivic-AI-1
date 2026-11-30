# OmniCivic AI ("Mohalla Awaaz") — Autonomous Civic Incident Intelligence

> **Tagline:** *"Different complaints. One hidden signal."*  
> **Mohalla Awaaz:** *"Bolun complaint kara. Aamhi pudhe gheun jau."*

OmniCivic AI is a voice-first, multi-agent civic incident intelligence platform for **citizens**, **field repair teams**, **ward officers**, and **municipal administrators**. Citizens can file complaints by voice or text with no login required; OmniCivic AI correlates spatial and temporal proximity across reports, uncovers cascading infrastructure root causes, sequences multi-department response plans, and verifies field repairs with GPS + photo checks.

---

## 🎙️ Voice Engines (Mohalla Awaaz)

The unified **Report an Issue** screen (`/report`; `/voice` redirects here) supports a 3-tier speech-to-text pipeline (`STT_ENGINE_ORDER=wispr,browser,text`):

1. **Wispr Flow API (Primary when configured):** Set `WISPR_API_KEY` in the backend environment. The browser records audio, converts it in-browser to 16 kHz mono 16-bit PCM WAV (`wavEncoder.ts`), and proxies it through `POST /voice/transcribe`.
2. **Browser Web Speech API (Automatic Fallback):** Used automatically when `WISPR_API_KEY` is not set or Wispr is unavailable.
3. **Typed Text & Sample Voice Notes (Always Available):** Works on every browser (including Firefox and noisy environments), with a plain `<textarea>` compatible with system-wide dictation tools.

Without any `WISPR_API_KEY` or LLM API keys, the entire voice, interpretation, clustering, and verification flow runs in **100% deterministic offline mode**.

---

## 🔐 Roles & Access Control (RBAC)

Authentication uses HS256 JWTs (`backend/auth/`) driven by a single-source-of-truth permission map (`backend/auth/permissions.py`) and server-computed `capabilities` (`GET /auth/me`):

| Role | Screen(s) | Capabilities |
|:--|:--|:--|
| **Guest** | `/`, `/report`, `/track/:id` | File voice/text/photo complaints with no login; track via unguessable `tracking_token` |
| **Citizen** | `/my-complaints`, `/account` | View own complaints, delete own voice data or account |
| **Field Officer** | `/assignments`, `/assignments/:id` | View assigned incidents only (no citizen PII), upload repair photo + GPS, run verification |
| **Officer** | `/dashboard` | View all reports & incidents, run AI analysis, approve plans, assign field officers, advance SLA time (`+3d`) |
| **Demo Admin** | `/admin/users`, `/settings`, `/dashboard` | **Read-only** inspection of users, masked AI settings, and operations (mutations return 403) |
| **Real Admin** | `/admin/users`, `/settings`, `/dashboard` | Full user/role management, AI provider config, and demo seed reset |

For hackathon demos, `/login` provides **1-click Demo Login** buttons for **Citizen**, **Field Officer**, **Officer**, and **Admin** (controlled by `DEMO_ACCOUNTS_ENABLED`).

---

## 🛠️ Multi-Agent Pipeline & External Tools

- **Orchestrator (`backend/agents/orchestrator.py`):** Sole writer of `incidents` and `agent_logs`. Uses `_PIPELINE_LOCK` to join existing open incidents in a cluster, merge overlapping incidents (`MERGED_INTO`), or create a new incident when none exists.
- **Agents:** Perception (multimodal or text/voice fallback), Clustering (180m / 7-day Haversine), Incident Detection, Agentic Reasoning + Critic Reflection, Root Cause, Civic Impact (0–100), Response Planning (topological sort), Filing, Escalation, and Verification (<100m GPS + photo match).
- **Keyless Tools:** Open-Meteo Weather API, OSM Overpass (sensitive sites within 250m), OSM Nominatim + local 30-landmark Mumbai/Pune gazetteer (`backend/data/gazetteer.json`), Civic Dependency Graph, and Episodic Memory.

---

## 🐳 One-Command Docker Startup

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/) (with Docker Compose v2):

```bash
docker compose up --build
```

- **Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:8000` · Swagger: `http://localhost:8000/docs` · Health: `http://localhost:8000/health`
- **MongoDB:** `localhost:27017` (automatically seeded on first boot; persisted in the `mongo_data` volume)
- Stop containers: `docker compose down` (add `-v` to wipe the database volume and re-seed fresh)

---

## 🚀 Quick Local Startup

### 1. Backend (FastAPI + MongoDB)
```bash
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1        # Windows (or: source venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env               # Set MONGODB_URI and JWT_SECRET
python -m scripts.seed_data        # Seed 50 reports & 4 distinct demo incidents
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
- API: `http://localhost:8000` · Swagger: `http://localhost:8000/docs` · Health: `http://localhost:8000/health`

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
cp .env.example .env               # VITE_API_BASE_URL=http://localhost:8000
npm run dev
```
- App: `http://localhost:5173`

---

## ☁️ Deployment (Vercel + Render + MongoDB Atlas)

- **Backend:** Blueprint in [render.yaml](file:///d:/WebSites/OmniCivic%20AI/render.yaml) (`rootDir: backend`, `APP_ENV=production`, `ENABLE_DEV_ENDPOINTS=false`).
- **Frontend:** SPA rewrite in [frontend/vercel.json](file:///d:/WebSites/OmniCivic%20AI/frontend/vercel.json) (`rootDir: frontend`, set `VITE_API_BASE_URL`).
- **Guides:** See [docs/DEPLOYMENT.md](file:///d:/WebSites/OmniCivic%20AI/docs/DEPLOYMENT.md), [docs/AUTH.md](file:///d:/WebSites/OmniCivic%20AI/docs/AUTH.md), [docs/DEMO_CHECKLIST.md](file:///d:/WebSites/OmniCivic%20AI/docs/DEMO_CHECKLIST.md), and [docs/ROLE_AUDIT.md](file:///d:/WebSites/OmniCivic%20AI/docs/ROLE_AUDIT.md).

---

## 🔧 Testing & Maintenance

| Action | Command |
|:--|:--|
| **Run Auth, Voice, Unified Report & Dedupe Tests** | `python -m pytest tests/test_auth_rbac.py tests/test_voice_and_wispr.py tests/test_unified_report.py tests/test_incident_dedupe_and_caps.py -v` (in `backend/`) |
| **Deduplicate Incidents (Dry-Run / Apply)** | `python -m scripts.dedupe_incidents` / `--apply` (in `backend/`) |
| **Reset & Seed Demo Data** | `python -m scripts.seed_data` (in `backend/`) |
| **Production Smoke Check** | `python scripts/smoke_prod.py <API_URL> <FRONTEND_URL>` (in `backend/`) |
| **Frontend Production Build** | `npm run build` (in `frontend/`) |

---

*Disclaimer: Prototype uses synthetic municipal data. All root-cause outputs are AI-generated hypotheses requiring physical verification.*
