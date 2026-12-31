#!/usr/bin/env python3
"""
Chupi University - rate limiting (backend, Python).

A small, dependency-free rate limiter with two backends:

* ``MemoryStore`` - in-memory token-bucket counters (useful for the Python
  backup server and offline tooling).
* ``MysqlStore`` - mirrors the Node ``mysql-rate-limit-store.mjs`` so the
  same rate-limit state can be shared with the Node API through MySQL.

Both expose ``check(key) -> (allowed: bool, remaining: int, reset_ms: int)``.

This is a defensive layer, not a substitute for application-level auth.
"""

from __future__ import annotations

import threading
import time
from typing import Dict, Optional, Tuple

try:  # pragma: no cover - optional, only used by MysqlStore
    import mysql.connector as _mysql  # type: ignore
except Exception:  # pragma: no cover
    _mysql = None


class RateLimitError(Exception):
    pass


class MemoryStore:
    """In-memory token-bucket store, thread-safe."""

    def __init__(self, limit: int, window_ms: int):
        self.limit = max(1, int(limit))
        self.window_ms = max(1, int(window_ms))
        self._buckets: Dict[str, Dict[str, float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> Tuple[bool, int, int]:
        now_ms = time.time() * 1000.0
        with self._lock:
            bucket = self._buckets.get(key)
            if not bucket or now_ms > bucket["reset_ms"]:
                bucket = {"count": 0, "reset_ms": now_ms + self.window_ms}
                self._buckets[key] = bucket
            bucket["count"] += 1
            remaining = max(0, self.limit - bucket["count"])
            allowed = bucket["count"] <= self.limit
            return allowed, remaining, int(bucket["reset_ms"])


class MysqlStore:
    """MySQL-backed rate limit store.

    Mirrors backend/mysql-rate-limit-store.mjs: a request_rate_limits table
    with (rate_key, hits, reset_at_ms). Uses INSERT ... ON DUPLICATE KEY
    UPDATE so concurrent clients are handled atomically.
    """

    def __init__(self, get_connection, limit: int, window_ms: int):
        if _mysql is None:
            raise RateLimitError("mysql-connector-python is required for MysqlStore")
        self.get_connection = get_connection
        self.limit = max(1, int(limit))
        self.window_ms = max(1, int(window_ms))

    def check(self, key: str) -> Tuple[bool, int, int]:
        now_ms = int(time.time() * 1000.0)
        reset_ms = now_ms + self.window_ms
        conn = self.get_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO request_rate_limits (rate_key, hits, reset_at_ms)
                    VALUES (%s, 1, %s)
                    ON DUPLICATE KEY UPDATE
                      hits = CASE WHEN reset_at_ms <= %s THEN 1 ELSE hits + 1 END,
                      reset_at_ms = CASE WHEN reset_at_ms <= %s THEN %s ELSE reset_at_ms END
                    """,
                    (key, reset_ms, now_ms, now_ms, reset_ms),
                )
                cur.execute(
                    "SELECT hits, reset_at_ms FROM request_rate_limits WHERE rate_key = %s",
                    (key,),
                )
                row = cur.fetchone()
            conn.commit()
        finally:
            try:
                conn.close()
            except Exception:
                pass
        if not row:
            return True, self.limit - 1, reset_ms
        hits, stored_reset = int(row[0]), int(row[1])
        if stored_reset <= now_ms:
            # Window expired; this hit starts a fresh window.
            return True, self.limit - 1, stored_reset
        remaining = max(0, self.limit - hits)
        allowed = hits <= self.limit
        return allowed, remaining, stored_reset


class RateLimiter:
    """Convenience wrapper around a store with a human-readable key."""

    def __init__(self, store, name: str = "api"):
        self.store = store
        self.name = name

    def check(self, key: str) -> Tuple[bool, int, int]:
        full_key = f"{self.name}:{key}"
        return self.store.check(full_key)

    def is_allowed(self, key: str) -> bool:
        allowed, _, _ = self.store.check(f"{self.name}:{key}")
        return allowed


__all__ = [
    "RateLimitError", "MemoryStore", "MysqlStore", "RateLimiter",
]
