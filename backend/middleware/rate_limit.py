import time
from collections import defaultdict
from threading import Lock

from fastapi import HTTPException, Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from core.config import get_settings


class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    Simple in-memory per-IP rate limit for intelligence routes.
    For multi-instance production, replace store with Redis (see docs/PRODUCTION.md).
    """

    def __init__(self, app, limit_per_minute: int | None = None):
        super().__init__(app)
        settings = get_settings()
        self.limit = limit_per_minute or settings.RATE_LIMIT_PER_MINUTE
        self._hits: dict[str, list[float]] = defaultdict(list)
        self._lock = Lock()

    def _client_ip(self, request: Request) -> str:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
        if request.client:
            return request.client.host
        return "unknown"

    def _allow(self, key: str) -> bool:
        now = time.time()
        window_start = now - 60.0
        with self._lock:
            self._hits[key] = [t for t in self._hits[key] if t > window_start]
            if len(self._hits[key]) >= self.limit:
                return False
            self._hits[key].append(now)
            return True

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path
        if path.startswith("/api/v1/intelligence") and request.method in ("POST", "GET"):
            ip = self._client_ip(request)
            if not self._allow(ip):
                raise HTTPException(
                    status_code=429,
                    detail="Rate limit exceeded. Try again in a minute.",
                )
        return await call_next(request)
