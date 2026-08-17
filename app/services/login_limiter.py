import math
import threading
import time
from collections import deque
from dataclasses import dataclass, field

from app.config import settings


@dataclass
class LoginAttempts:
    failures: deque[float] = field(default_factory=deque)
    locked_until: float = 0.0


_attempts: dict[str, LoginAttempts] = {}
_lock = threading.Lock()


def retry_after_seconds(key: str, now: float | None = None) -> int:
    checked_at = time.monotonic() if now is None else now
    with _lock:
        bucket = _attempts.get(key)
        if bucket is None:
            return 0
        _prune(bucket, checked_at)
        if bucket.locked_until <= checked_at:
            if not bucket.failures:
                _attempts.pop(key, None)
            return 0
        return max(1, math.ceil(bucket.locked_until - checked_at))


def record_failure(key: str, now: float | None = None) -> int:
    failed_at = time.monotonic() if now is None else now
    with _lock:
        bucket = _attempts.setdefault(key, LoginAttempts())
        _prune(bucket, failed_at)
        if bucket.locked_until > failed_at:
            return max(1, math.ceil(bucket.locked_until - failed_at))
        bucket.failures.append(failed_at)
        if len(bucket.failures) >= settings.auth_login_max_attempts:
            bucket.locked_until = failed_at + settings.auth_login_lockout_seconds
            return settings.auth_login_lockout_seconds
        return 0


def reset_failures(key: str) -> None:
    with _lock:
        _attempts.pop(key, None)


def reset_all_failures() -> None:
    with _lock:
        _attempts.clear()


def _prune(bucket: LoginAttempts, now: float) -> None:
    cutoff = now - settings.auth_login_window_seconds
    while bucket.failures and bucket.failures[0] < cutoff:
        bucket.failures.popleft()
    if bucket.locked_until <= now:
        bucket.locked_until = 0.0
