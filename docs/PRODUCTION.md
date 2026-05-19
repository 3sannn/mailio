# Mailio — Production Readiness Plan

This document is the authoritative roadmap to take Mailio from a working prototype to a dependable production system **without rewriting the app**. New work is **additive** (env, Docker, middleware, schema); existing routes and UI flows stay the same until each phase is explicitly implemented.

---

## Current state (baseline)

| Layer | What works today | Production gap |
|-------|------------------|----------------|
| Frontend | Single-page app, Supabase auth, analyze + bulk upload UI | Usage in `localStorage`; bulk jobs not polled; no error boundaries |
| API | DNS + rule-based `IntelligenceService` | No auth on `/intelligence/*`; in-memory bulk jobs |
| Auth | Supabase client-side | Backend JWT only on `/users/me`; stub `/auth/login` |
| Data | None persisted | Postgres in Docker unused |
| Jobs | FastAPI `BackgroundTasks` | Celery scaffold unused; jobs lost on restart |
| Branding | “AI” in titles | No LLM calls; `OPENROUTER_API_KEY` unused |

---

## Phase 0 — Cleanup (done in repo)

- Removed `__pycache__` / `.pyc` (also ignored in `.gitignore`)
- Removed dead `DEMO_RESULTS`, unused `DetailRow` / `ResultSection`, unused UI kit files
- Removed unused imports (`Card`, `Badge`, `ShieldCheck`, `User`)

**Keep (not dead):** `backend/workers/` — future Celery path; `auth.py` stub — router structure.

---

## Phase 1 — Foundation (partially done)

### 1.1 Environment

| File | Purpose |
|------|---------|
| `.env.example` | Next.js public vars |
| `backend/.env.example` | API secrets, DB, Redis, Supabase JWT |

**Action:** Copy to `.env.local` and `backend/.env`; never commit real secrets.

### 1.2 Run stack locally

```bash
docker compose up -d db redis api
cd backend && uvicorn main:app --reload --port 8000   # if not using compose api
npm run dev
```

### 1.3 Health & observability (added)

- `GET /health` — version + status
- `GET /health/live` — liveness (K8s)
- `GET /health/ready` — readiness
- Request ID + access logs (`middleware/request_logging.py`)
- Per-IP rate limit on `/api/v1/intelligence/*` (`middleware/rate_limit.py`)

**Production upgrade:** Replace in-memory rate limit with Redis (same middleware interface).

### 1.4 CORS

Set `CORS_ORIGINS=https://app.yourdomain.com` in production. Empty = `*` (dev-friendly default).

---

## Phase 2 — Data & quotas (high priority)

### 2.1 Supabase schema

Run `supabase/schema.sql` in your Supabase project:

- `profiles` — plan + `usage_count`
- `analyses` — history per user
- RLS policies + signup trigger

### 2.2 Move usage off localStorage

**Add** (do not remove existing flow until tested):

1. After successful analyze, `INSERT` into `analyses` and increment `profiles.usage_count` via Supabase client or RPC.
2. On login, read `usage_count` from `profiles` instead of `localStorage`.
3. Enforce free limit (15) in a Supabase RPC **and** optionally on API with JWT.

**Why both:** Client UX + server cannot be bypassed.

### 2.3 Persist analysis history

Optional `GET /api/v1/users/analyses` — new route; dashboard can later load history without changing current “session results” behavior.

---

## Phase 3 — API hardening

### 3.1 Protect intelligence routes

**Add** to `intelligence.py` routes only:

```python
user: dict = Depends(get_current_user)  # optional for /analyze in dev
```

Use env `REQUIRE_AUTH=true` in production; keep public analyze off in dev via flag.

### 3.2 Bulk jobs on Redis

**Add** `services/job_store.py`:

- `create_job`, `update_progress`, `get_job` backed by Redis
- Replace `_jobs` dict in `intelligence.py` when `REDIS_URL` is set; fall back to in-memory for local dev

**Frontend (additive):** Poll `GET /analyze/bulk/{job_id}` from Lists tab; merge results into state when `SUCCESS` — existing fake progress bar can remain until polling is wired.

### 3.3 Celery (optional scale)

Wire `process_bulk_csv` when batch size > 500 or job duration > 30s. Keep `BackgroundTasks` for small batches to avoid behavior change.

### 3.4 Remove or implement stub auth

Either delete `POST /auth/login` dummy or implement Supabase token exchange — avoid shipping `dummy_token` in production.

---

## Phase 4 — Frontend production

| Item | Implementation |
|------|----------------|
| Env validation | Add `src/lib/env.ts` — warn if Supabase vars missing |
| API client | Add `src/lib/mailio-api.ts` — thin wrappers; page keeps same calls initially |
| Error boundary | `app/error.tsx` + `app/global-error.tsx` |
| Bulk polling | `useEffect` + interval on `job_id` from bulk response |
| Honest copy | Title: “Email Intelligence” unless LLM is added |

Deploy: Vercel (Next) + Fly.io / Railway / ECS (API).

---

## Phase 5 — Dependability & DNS intelligence

### 5.1 SMTP / mailbox verification (optional)

Current engine is DNS + heuristics only. For higher accuracy **add**:

- SMTP RCPT probe (with timeouts, rate limits, legal ToS)
- Third-party verifier API (Hunter, NeverBounce) behind adapter interface

Do not remove existing scoring; **blend** scores.

### 5.2 LLM enrichment (optional)

If you want real “AI”:

1. After rule-based result, call OpenRouter with structured JSON schema.
2. Gate on `OPENROUTER_API_KEY` and Pro plan.
3. Label UI: “AI-enhanced insight” vs “Rule-based insight”.

### 5.3 OCR tab

Separate worker + storage (S3/Supabase Storage); not blocking core outreach.

---

## Phase 6 — Billing & Pro

| Feature | Stack suggestion |
|---------|------------------|
| Subscriptions | Stripe Checkout + Customer Portal |
| Webhooks | `backend/api/v1/webhooks/stripe.py` → update `profiles.plan` |
| API keys | `api_keys` table, hash keys, `Depends(verify_api_key)` on intelligence routes |

---

## Phase 7 — Operations checklist

### Security

- [ ] Rotate `SECRET_KEY`, `SUPABASE_JWT_SECRET`
- [ ] `CORS_ORIGINS` set to production domain only
- [ ] `REQUIRE_AUTH=true` on intelligence endpoints
- [ ] Rate limits via Redis in multi-instance deploy
- [ ] Supabase RLS verified with anon + authenticated tests

### Reliability

- [ ] Postgres backups (Supabase managed or RDS)
- [ ] Redis persistence for job queue
- [ ] Uptime checks on `/health/live`
- [ ] Log aggregation (Datadog, Axiom, CloudWatch)

### CI/CD

```yaml
# Suggested pipeline
- npm run lint && npm run build
- pytest backend/tests (add tests for IntelligenceService scoring)
- docker build backend && push
- deploy api + vercel --prod
```

### SLO targets (recommended)

| Metric | Target |
|--------|--------|
| Single analyze p95 | < 3s |
| API availability | 99.5% |
| Bulk job success rate | > 99% |
| DNS resolver errors | < 1% with retry |

---

## What was added in this pass (no behavior break)

| Addition | Location |
|----------|----------|
| Env templates | `.env.example`, `backend/.env.example` |
| API Docker image | `backend/Dockerfile` |
| Compose API service | `docker-compose.yml` → `api` |
| Logging + rate limit middleware | `backend/middleware/` |
| Config: CORS + rate limit | `backend/core/config.py` |
| Extra health routes | `backend/main.py` |
| DB schema reference | `supabase/schema.sql` |
| Gitignore Python/IDE | `.gitignore` |

---

## Recommended implementation order

1. **Week 1:** Phase 1 env + Docker + deploy API/frontend to staging  
2. **Week 2:** Phase 2 Supabase schema + server-side usage limits  
3. **Week 3:** Phase 3 Redis jobs + bulk polling + JWT on API  
4. **Week 4:** Phase 4 error handling + monitoring + CORS lockdown  
5. **Later:** Stripe, LLM, SMTP verification as product decisions  

---

## Success criteria (“production ready”)

- User can sign up, analyze emails, hit quota, upgrade — **without losing data on refresh**
- Bulk CSV completes with real progress and retrievable results after API restart (Redis)
- No anonymous abuse of analyze endpoints in production
- Health checks pass in orchestrator; logs traceable by `X-Request-ID`
- Marketing matches product (rule-based intelligence unless LLM enabled)

For questions on a specific phase, implement one phase at a time and keep the existing `page.tsx` flow until the new path is verified in staging.
