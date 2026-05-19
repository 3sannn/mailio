"""
Redis-backed bulk job store (optional).

Wire into intelligence.py when ready:
  from services.job_store import get_job_store
  store = get_job_store()
  store.set_job(job_id, {...})

Falls back to in-memory dict when Redis is unavailable — same shape as current _jobs.
"""

from __future__ import annotations

import json
from typing import Any, Dict, Optional

from core.config import get_settings

_memory: Dict[str, Dict[str, Any]] = {}


class JobStore:
    def get(self, job_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def set(self, job_id: str, data: Dict[str, Any]) -> None:
        raise NotImplementedError


class MemoryJobStore(JobStore):
    def get(self, job_id: str) -> Optional[Dict[str, Any]]:
        return _memory.get(job_id)

    def set(self, job_id: str, data: Dict[str, Any]) -> None:
        _memory[job_id] = data


class RedisJobStore(JobStore):
    def __init__(self, url: str):
        import redis

        self._client = redis.from_url(url, decode_responses=True)
        self._prefix = "mailio:job:"

    def get(self, job_id: str) -> Optional[Dict[str, Any]]:
        raw = self._client.get(f"{self._prefix}{job_id}")
        return json.loads(raw) if raw else None

    def set(self, job_id: str, data: Dict[str, Any]) -> None:
        self._client.setex(
            f"{self._prefix}{job_id}",
            60 * 60 * 24,
            json.dumps(data),
        )


def get_job_store() -> JobStore:
    settings = get_settings()
    try:
        import redis

        client = redis.from_url(settings.REDIS_URL, decode_responses=True)
        client.ping()
        return RedisJobStore(settings.REDIS_URL)
    except Exception:
        return MemoryJobStore()
