import asyncio
import uuid
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from services.intelligence_service import intelligence_service

router = APIRouter()

# ── In-memory job store (no Redis required) ──────────────────
_jobs: Dict[str, Dict[str, Any]] = {}


class AnalyzeRequest(BaseModel):
    query: str  # email address or domain


class IntelligenceResult(BaseModel):
    score: int
    prediction: str
    validation: str
    domain_health: str
    dmarc: Optional[str] = None
    provider: Optional[str] = None
    mx_records: Optional[List[str]] = None
    insight: str


class AnalyzeResponse(BaseModel):
    id: str
    status: str
    message: str
    result: Optional[IntelligenceResult] = None


class BulkAnalyzeRequest(BaseModel):
    queries: List[str]


# ── Background bulk processor (no Celery / Redis needed) ─────

async def _run_bulk_job(job_id: str, queries: List[str]) -> None:
    """
    Runs all queries asynchronously in the background.
    Stores progress + results in the in-memory _jobs dict.
    """
    total = len(queries)
    _jobs[job_id] = {"state": "RUNNING", "current": 0, "total": total, "results": []}

    # Process in chunks of 10 concurrently to avoid hammering DNS
    chunk_size = 10
    results = []

    for i in range(0, total, chunk_size):
        chunk = queries[i : i + chunk_size]
        chunk_results = await asyncio.gather(
            *[intelligence_service.analyze_target(q) for q in chunk],
            return_exceptions=True,
        )
        for q, res in zip(chunk, chunk_results):
            if isinstance(res, Exception):
                results.append({"query": q, "error": str(res)})
            else:
                results.append({"query": q, "result": res})

        _jobs[job_id]["current"] = min(i + chunk_size, total)
        _jobs[job_id]["results"] = results

    _jobs[job_id]["state"] = "SUCCESS"
    _jobs[job_id]["current"] = total


# ── Routes ────────────────────────────────────────────────────

@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_target(request: AnalyzeRequest):
    """
    Run the full intelligence pipeline for a single email or domain.
    """
    if not request.query.strip():
        raise HTTPException(status_code=422, detail="Query cannot be empty.")

    result = await intelligence_service.analyze_target(request.query.strip())

    return {
        "id": str(uuid.uuid4()),
        "status": "completed",
        "message": f"Intelligence complete for '{request.query}'",
        "result": result,
    }


@router.post("/analyze/bulk")
async def analyze_bulk(
    request: BulkAnalyzeRequest,
    background_tasks: BackgroundTasks,
):
    """
    Enqueue a list of emails/domains for background async processing.
    No Redis or Celery required — runs in FastAPI's background task system.
    Returns a job_id to poll for status and results.
    """
    if not request.queries:
        raise HTTPException(status_code=422, detail="queries list cannot be empty.")

    # Deduplicate, strip whitespace, cap at 500
    unique_queries = list(
        dict.fromkeys(q.strip() for q in request.queries if q.strip())
    )[:500]

    job_id = str(uuid.uuid4())
    _jobs[job_id] = {"state": "PENDING", "current": 0, "total": len(unique_queries), "results": []}

    background_tasks.add_task(_run_bulk_job, job_id, unique_queries)

    return {
        "job_id": job_id,
        "status": "queued",
        "count": len(unique_queries),
        "message": f"Queued {len(unique_queries)} targets for intelligence processing.",
    }


@router.get("/analyze/bulk/{job_id}")
async def get_bulk_status(job_id: str):
    """
    Poll a background job for its processing status and results.
    """
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")

    total = job["total"] or 1
    progress = round((job["current"] / total) * 100)

    return {
        "state": job["state"],
        "progress": progress,
        "current": job["current"],
        "total": job["total"],
        "result": job.get("results") if job["state"] == "SUCCESS" else None,
    }
