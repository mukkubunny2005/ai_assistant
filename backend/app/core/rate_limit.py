"""Thread-safe in-memory sliding-window rate limiter."""

from collections import defaultdict, deque
from threading import Lock
import time
from fastapi import Request
from app.core.config import get_settings
from app.core.errors import RateLimitError


class SlidingWindowRateLimiter:
    """Limits requests per client key over a 60-second window."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, limit_per_minute: int) -> None:
        now = time.monotonic()
        cutoff = now - 60.0
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit_per_minute:
                retry_after = max(1, int(60 - (now - q[0])))
                raise RateLimitError(retry_after=retry_after)
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


async def enforce_rate_limit(request: Request) -> None:
    """FastAPI dependency applying rate limits by authenticated user or client IP."""
    settings = get_settings()
    user_id = getattr(request.state, "user_id", None)
    client_host = request.client.host if request.client else "unknown"
    key = f"user:{user_id}" if user_id else f"ip:{client_host}"
    rate_limiter.check(key, settings.rate_limit_requests_per_minute)
