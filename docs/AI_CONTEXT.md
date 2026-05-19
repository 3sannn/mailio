# Mailio — Complete AI Context Document

> **Purpose of this file:** Feed this entire document to an AI assistant (Cursor, ChatGPT, Claude, etc.) at the start of a session so it has exact, current knowledge of the Mailio project without guessing.  
> **Repository:** `mailio` (monorepo: Next.js frontend + FastAPI backend)  
> **Last aligned with codebase:** Production-prep pass (middleware, Docker, schema reference, cleanup of dead demo data in `page.tsx`).

---

## 1. Executive summary

**Mailio** is a B2B **email and domain intelligence** web application for **sales and outreach teams**. Users enter an email address or domain; the system returns a **deliverability score (0–99)**, validation classification, DNS/mail infrastructure signals (MX, SPF, DMARC, DKIM hints, provider), and a **text recommendation** for whether/how to contact that address.

**It is NOT:**
- An email client, sequencer, or campaign sender
- A full CRM
- An LLM-powered product today (despite “AI” in some titles)

**It IS:**
- An upstream **qualification layer** (like a validator + light enrichment) before cold outreach
- **Rule-based + DNS-based** analysis (`IntelligenceService`), not generative AI
- A **freemium** product UI: 15 free analyses per user (enforced client-side today), Pro at $29/mo (UI only, billing not implemented)

---

## 2. Product goals and user flows

### Target users
Outbound SDRs, founders doing cold email, growth marketers validating lead lists.

### Core user journeys (all implemented in UI)

| Journey | Steps | Auth required |
|---------|--------|---------------|
| Single analyze | Dashboard → enter email/domain → Analyze | Yes (modal if not signed in) |
| Bulk CSV | Dashboard → Bulk tab → upload CSV → Start Analysis | Uses API if parsed rows exist; progress UI is partly simulated |
| Outreach | Nav → Outreach → contacts grouped by score | No extra API; uses in-session `results` state |
| Lists | Nav → Lists → shows uploaded batch queue items | Local state only |
| Settings | Account, usage bar, read-only API URL display | Optional sign-in |

### Monetization (UI-defined, not fully built)
- **Free:** 15 analyses per user (`FREE_LIMIT = 15` in `src/app/page.tsx`)
- **Pro ($29/mo):** Unlimited analyses, bulk CSV, DMARC/DKIM reports, API access — upgrade buttons are placeholders
- Usage stored in **`localStorage`** key `mailio_usage_{userId}` — **not** in database yet

---

## 3. Architecture overview

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (Next.js 16 App Router, React 19, single page app)      │
│  src/app/page.tsx — entire product UI (~720 lines)               │
│  Supabase Auth (email/password) — client-side only for analyze   │
└────────────────────────────┬────────────────────────────────────┘
                             │ fetch JSON
                             │ NEXT_PUBLIC_API_URL (default :8000)
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│  FastAPI backend (Python) — backend/main.py                      │
│  Middleware: RequestLogging, RateLimit, CORS                     │
│  /api/v1/intelligence/* — analyze (no JWT today)                 │
│  /api/v1/users/me — JWT required (Supabase HS256)                │
│  /api/v1/auth/login — STUB returns dummy_token                   │
└────────────────────────────┬────────────────────────────────────┘
                             │ async DNS (8.8.8.8, 1.1.1.1, 9.9.9.9)
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│  IntelligenceService — backend/services/intelligence_service.py │
│  email-validator, dnspython, heuristics, template insights      │
└─────────────────────────────────────────────────────────────────┘

Optional infra (Docker Compose, not required for dev):
  PostgreSQL 15, Redis 7, API container (backend/Dockerfile)
```

### Important architectural constraints for AI assistants
1. **Single-page frontend:** Almost all UI lives in `src/app/page.tsx`. Do not split into routes unless explicitly asked.
2. **Additive changes preferred:** User has requested not to break existing behavior/structure when extending.
3. **Next.js 16:** Project uses breaking changes vs older Next — read `node_modules/next/dist/docs/` before assuming APIs (`AGENTS.md`).
4. **No LLM in pipeline:** `OPENROUTER_API_KEY` in config is unused.

---

## 4. Technology stack

### Frontend
| Technology | Version (package.json) | Role |
|------------|------------------------|------|
| Next.js | 16.2.6 | App framework, `src/app/` |
| React | 19.2.4 | UI |
| TypeScript | ^5 | Types |
| Tailwind CSS | ^4 | Styling (`globals.css`, `paper-card` utility) |
| Framer Motion | ^12 | Animations |
| Supabase JS + SSR | ^2 / ^0.10 | Auth |
| shadcn/ui + Base UI | various | Dialog, Button, Input, Tabs, Tooltip, Sonner |
| PapaParse | ^5.5 | CSV parsing in `file-upload.tsx` |
| react-dropzone | ^15 | File upload |

### Backend
| Technology | Role |
|------------|------|
| FastAPI | HTTP API |
| uvicorn | ASGI server |
| pydantic / pydantic-settings | Models, env config |
| dnspython (async resolver) | MX, TXT, DKIM lookups |
| email-validator | Syntax validation (no SMTP deliverability check) |
| PyJWT | Validate Supabase JWT on `/users/me` |
| redis, celery | In requirements; Celery **not wired** to bulk API path |
| sqlalchemy, asyncpg | In requirements; **no ORM models** in repo yet |

### Infrastructure
| Service | File | Status |
|---------|------|--------|
| PostgreSQL | `docker-compose.yml` → `db` | Running in Docker; **unused by app code** |
| Redis | `docker-compose.yml` → `redis` | Running; `job_store.py` ready, **not wired** to intelligence routes |
| API container | `docker-compose.yml` → `api` | Builds `backend/Dockerfile` |

---

## 5. Repository structure (source files)

```
mailio/
├── src/
│   ├── app/
│   │   ├── layout.tsx          # Metadata, fonts (DM Sans/Mono), Toaster
│   │   ├── page.tsx            # MAIN APP — Dashboard, Outreach, Lists, Settings
│   │   └── globals.css         # Theme tokens, .paper-card, score chips
│   ├── components/
│   │   ├── auth-modal.tsx      # Supabase sign-in/up dialog
│   │   ├── file-upload.tsx     # CSV / image dropzone (OCR tab placeholder)
│   │   └── ui/                 # shadcn primitives (button, dialog, input, tabs, …)
│   └── lib/
│       ├── supabase/client.ts  # createBrowserClient()
│       └── utils.ts            # cn() helper
├── backend/
│   ├── main.py                 # FastAPI app, middleware, health routes
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── core/config.py          # Settings from .env
│   ├── api/
│   │   ├── router.py           # Mounts v1 routers
│   │   ├── deps.py             # get_current_user (JWT)
│   │   └── v1/
│   │       ├── intelligence.py # analyze, bulk, job status
│   │       ├── auth.py         # STUB login
│   │       └── users.py        # GET /me
│   ├── services/
│   │   ├── intelligence_service.py  # Core engine
│   │   └── job_store.py        # Redis/memory job store (not wired to routes)
│   ├── middleware/
│   │   ├── request_logging.py  # X-Request-ID, access logs
│   │   └── rate_limit.py       # Per-IP limit on intelligence paths
│   └── workers/
│       ├── celery_app.py       # Celery config (unused by HTTP bulk)
│       └── tasks.py            # process_bulk_csv task (unused by HTTP bulk)
├── supabase/
│   └── schema.sql              # profiles, analyses, RLS — run manually in Supabase
├── docs/
│   ├── PRODUCTION.md           # Phased production roadmap
│   └── AI_CONTEXT.md           # This file
├── docker-compose.yml
├── .env.example                # Frontend env template
├── backend/.env.example        # Backend env template
├── package.json
├── AGENTS.md                   # Next.js 16 warning for agents
└── README.md                   # Default create-next-app readme (not product-specific)
```

**Note:** `backend/venv/` may exist locally — should be gitignored, not part of source truth.

---

## 6. Frontend deep dive (`src/app/page.tsx`)

### State model (client-only session)
```typescript
type AnalysisResult = {
  query: string;
  score: number;
  prediction: string;      // e.g. "Highly Responsive", "Do Not Contact"
  validation: string;    // e.g. "Valid — Personal", "Role Account"
  domain_health: string; // e.g. "Excellent", "Poor"
  insight: string;
  provider?: string;
  dmarc?: string;
  mx_records?: string[];
};

type ActivePage = "dashboard" | "outreach" | "lists" | "settings";
```

| State variable | Purpose |
|----------------|---------|
| `user` | Supabase user or null |
| `usageCount` | Analyses used (localStorage) |
| `results` | Analysis cards on dashboard + Outreach source |
| `queueItems` | Bulk upload list with fake progress |
| `searchQuery`, `isAnalyzing` | Single analyze input |
| `activePage` | Nav between 4 sections |
| `isAuthOpen`, `showUpgrade` | Modals |

### Score → UI verdict mapping (frontend only)
| Score | Chip label |
|-------|------------|
| > 75 | Safe to Contact |
| 45–75 | Proceed with Caution |
| ≤ 45 | Do Not Contact |

**Gap:** Backend `prediction` field is **not displayed** on `ResultCard` (only `validation` in grid as "Email Type").

### API calls from frontend
```typescript
const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

// Single
POST `${apiUrl}/api/v1/intelligence/analyze`
Body: { query: string }
→ merges data.result into results with query field

// Bulk
POST `${apiUrl}/api/v1/intelligence/analyze/bulk`
Body: { queries: string[] }  // max 50 from CSV slice in UI
→ toast with job_id; does NOT poll GET /analyze/bulk/{job_id}
→ progress bar is setInterval simulation, not real job status
```

### Components defined inside `page.tsx`
- `ScoreRing` — circular score badge
- `UpgradeModal` — free limit upsell
- `ResultCard` — analysis result display
- `OutreachPage` — tiered contact lists
- `ListsPage` — CSV queue display
- `SettingsPage` — account, usage, API URL (read-only)
- `Dashboard` (default export) — root component

### Auth (`src/components/auth-modal.tsx`)
- `signInWithPassword` / `signUp` via Supabase
- Dev bypass: if error contains "email logins are disabled", simulates `dev-user-001` in development
- Does **not** send JWT to FastAPI on analyze requests

### Settings → “API” section
- **Purpose:** Display read-only `NEXT_PUBLIC_API_URL` (where frontend sends analyze requests)
- **Not:** API key management, interactive API console, or editable endpoint

### OCR / Image tab
- `FileUpload` with `acceptType="image"` → toast "OCR processing coming soon" only

---

## 7. Backend API reference

**Base URL:** `http://127.0.0.1:8000` (default)  
**Prefix:** `/api/v1`

### Health (no auth)
| Method | Path | Response |
|--------|------|----------|
| GET | `/health` | `{ status, message, version }` |
| GET | `/health/live` | `{ status: "ok" }` |
| GET | `/health/ready` | `{ status: "ok", ready: true }` |

### Intelligence (no auth currently; rate-limited)
| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/intelligence/analyze` | `{ "query": "email or domain" }` | `{ id, status, message, result }` |
| POST | `/intelligence/analyze/bulk` | `{ "queries": ["a@b.com", ...] }` | `{ job_id, status, count, message }` |
| GET | `/intelligence/analyze/bulk/{job_id}` | — | `{ state, progress, current, total, result? }` |

**Bulk job states:** `PENDING` → `RUNNING` → `SUCCESS`  
**Storage:** In-process dict `_jobs` in `intelligence.py` — **lost on API restart**  
**Limits:** Dedupe queries, max **500** per bulk request; UI sends max **50** from CSV

### Users (Bearer JWT required)
| Method | Path | Headers | Response |
|--------|------|---------|----------|
| GET | `/users/me` | `Authorization: Bearer <supabase_jwt>` | `{ status, user: payload }` |

### Auth (stub — do not use in production)
| Method | Path | Response |
|--------|------|----------|
| POST | `/auth/login` | `{ "token": "dummy_token" }` |

### Intelligence `result` object shape
```json
{
  "score": 85,
  "prediction": "Good Candidate",
  "validation": "Valid — Personal",
  "domain_health": "Excellent",
  "dmarc": "Enforced (reject)",
  "provider": "Google Workspace",
  "mx_records": ["aspmx.l.google.com", "..."],
  "insight": "Named individual detected..."
}
```

---

## 8. Intelligence engine (`IntelligenceService`)

**File:** `backend/services/intelligence_service.py`  
**Singleton:** `intelligence_service = IntelligenceService()`

### Pipeline for email (`query` contains `@`)
1. **Syntax** — `validate_email(..., check_deliverability=False)`
2. **Parallel DNS** — MX, SPF (TXT), DMARC (`_dmarc.{domain}`), DKIM hints (common selectors)
3. **No MX** → score ~5, "Will Bounce"
4. **Signals** — provider from MX hostnames, domain health score, local-part classification, catch-all heuristic
5. **Composite score** — base 50 + health contribution + local-part modifiers − catch-all penalty; clamped 2–99
6. **Labels** — `prediction`, `validation` from rules
7. **Insight** — **template strings** (if/else), not LLM

### Local-part classification
| Type | Examples | Effect |
|------|----------|--------|
| role | info@, support@ | "Do Not Contact", large score penalty |
| executive | ceo, founder in local | boost, "Highly Responsive" |
| personal | firstname.lastname | "Good Candidate" |
| catch-all | MS365 heuristic | "Uncertain — Catch-all" |
| unknown | other | moderate/low |

### Domain-only query (no `@`)
Infrastructure-focused score and ABM-style insight; no mailbox classification.

### What it does NOT do
- SMTP RCPT TO / mailbox existence verification
- LLM calls
- Third-party verifier APIs (Hunter, etc.)

---

## 9. Configuration and environment

### Frontend (`.env.local` from `.env.example`)
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

### Backend (`backend/.env` from `backend/.env.example`)
```
SECRET_KEY=
DATABASE_URL=postgresql+asyncpg://mailio:mailio_password@localhost:5432/mailio_db
REDIS_URL=redis://localhost:6379/0
SUPABASE_URL=
SUPABASE_KEY=
SUPABASE_JWT_SECRET=          # Required for /users/me
CORS_ORIGINS=                  # Empty → allow_origins ["*"]
RATE_LIMIT_PER_MINUTE=120       # Intelligence routes per IP per minute
OPENROUTER_API_KEY=             # Unused
```

### Config class
`backend/core/config.py` — `get_settings()` cached with `@lru_cache`

---

## 10. Authentication model

| Layer | Mechanism | Used by |
|-------|-----------|---------|
| Frontend | Supabase email/password | Gate analyze UI, display user in Settings |
| Backend `/users/me` | JWT decode HS256 with `SUPABASE_JWT_SECRET` | Optional; frontend does not call this today |
| Backend `/intelligence/*` | **None** | Anyone who can reach API can analyze |
| Backend `/auth/login` | Fake token | Legacy stub |

**Production gap:** Intelligence routes should require JWT + server-side quota (`supabase/schema.sql`).

---

## 11. Database schema (planned, not wired to app)

**File:** `supabase/schema.sql` — run in Supabase SQL editor

| Table | Purpose |
|-------|---------|
| `profiles` | `plan` (free/pro), `usage_count`, linked to `auth.users` |
| `analyses` | Historical `query` + `result` jsonb per user |
| RLS | Users read/write own rows only |
| Trigger | `handle_new_user` creates profile on signup |

**Postgres in Docker** is configured but **no SQLAlchemy models or migrations** exist in the Python app yet.

---

## 12. Background jobs and workers

| Mechanism | Used for bulk? | Notes |
|-----------|----------------|-------|
| FastAPI `BackgroundTasks` + `_jobs` dict | **Yes** | Current production path |
| Celery + Redis (`workers/`) | **No** | `process_bulk_csv` task exists but never called from API |
| `job_store.py` | **No** | `get_job_store()` → Redis if ping OK else memory; not imported in `intelligence.py` |

---

## 13. Middleware (production additions)

| Middleware | File | Behavior |
|------------|------|----------|
| RequestLoggingMiddleware | `request_logging.py` | `X-Request-ID`, logs method/path/status/duration |
| RateLimitMiddleware | `rate_limit.py` | 429 on `/api/v1/intelligence` POST/GET if IP exceeds `RATE_LIMIT_PER_MINUTE` |
| CORSMiddleware | `main.py` | Origins from `settings.cors_origin_list()` |

---

## 14. Branding vs reality (“AI”)

| Location | Text |
|----------|------|
| `layout.tsx` metadata | "AI Email Intelligence" |
| `main.py` FastAPI title | "Mailio AI Intelligence API" |
| Actual analysis | DNS + deterministic rules + template insights |

When extending the product, either **add real LLM** (OpenRouter) behind a feature flag or **rename** to "Email Intelligence" for accuracy.

---

## 15. Known gaps and technical debt

| Issue | Severity | Detail |
|-------|----------|--------|
| Usage in localStorage | High | Bypassable; not synced across devices |
| No auth on analyze API | High | Public intelligence endpoints |
| Bulk jobs in-memory | High | Lost on restart; UI doesn't poll real progress |
| `prediction` hidden in UI | Medium | Result card shows `validation` only in grid |
| MX hostnames hidden | Medium | UI shows count, not `mx_records[]` values |
| Pro / Stripe | Medium | UI only |
| Postgres unused | Medium | Schema exists for Supabase, not FastAPI ORM |
| Celery dead code path | Low | Keep for future scale |
| `/auth/login` stub | Low | Misleading if exposed |
| README | Low | Still default Next.js template |
| Unused shadcn files | Low | card, badge, skeleton, table, progress, separator may exist under `ui/` but are not imported by `page.tsx` |

---

## 16. Production roadmap (summary)

Full detail: `docs/PRODUCTION.md`

**Recommended order:**
1. Env + Docker + deploy staging  
2. Run `supabase/schema.sql`; move usage + history to Supabase  
3. JWT on intelligence routes; Redis `job_store` + bulk polling in UI  
4. CORS lockdown, monitoring, tests  
5. Optional: Stripe, LLM enrichment, SMTP verification, OCR worker  

---

## 17. Local development commands

```bash
# Infrastructure
docker compose up -d db redis
# Optional API in Docker:
docker compose up -d api

# Backend (from backend/, with venv and pip install -r requirements.txt)
uvicorn main:app --reload --port 8000

# Frontend (repo root)
npm install
npm run dev
# → http://localhost:3000
```

---

## 18. Coding conventions for AI assistants

1. **Preserve `page.tsx` monolith** unless user asks to split.
2. **Match existing style:** `paper-card`, muted foreground, Framer Motion on cards, `toast` from sonner.
3. **API URL pattern:** always `process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"`.
4. **Do not assume OpenAI/LLM** is available.
5. **Next.js 16:** verify APIs against installed version docs.
6. **Additive production work:** prefer new files (`lib/mailio-api.ts`, wire `job_store`) over rewriting flows until tested.
7. **Free limit constant:** `FREE_LIMIT = 15` in `page.tsx`.
8. **Score thresholds:** 75 and 45 are used consistently for chips and Outreach tiers.

---

## 19. Quick reference — files to touch for common tasks

| Task | Primary files |
|------|----------------|
| Change analyze UI/UX | `src/app/page.tsx` |
| Change scoring rules | `backend/services/intelligence_service.py` |
| Add API endpoint | `backend/api/v1/*.py`, `backend/api/router.py` |
| Protect API with auth | `backend/api/deps.py`, `intelligence.py` Depends |
| Persist usage | `supabase/schema.sql` + Supabase client in frontend |
| Bulk job persistence | `backend/services/job_store.py` + `intelligence.py` |
| Env / deploy | `.env.example`, `backend/.env.example`, `docker-compose.yml` |
| Rate limits / CORS | `backend/core/config.py`, `middleware/rate_limit.py` |

---

## 20. One-paragraph elevator pitch (for AI-generated copy)

Mailio helps outreach teams decide **who to email before they send**. It analyzes any email address or domain using real DNS signals—mail servers, SPF, DMARC, provider detection, and mailbox-pattern heuristics—and returns a clear deliverability score, risk classification, and actionable recommendation. Built as a fast Next.js dashboard with a Python intelligence API, it’s designed to sit upstream of sequencers and CRMs as the qualification layer for modern B2B outreach.

---

*End of AI context document. When the codebase changes, update this file in the same PR as structural changes.*
