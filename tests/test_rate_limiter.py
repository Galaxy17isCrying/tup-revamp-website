#!/usr/bin/env python3
"""Tests for backend/rate_limiter.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from rate_limiter import MemoryStore, RateLimiter, RateLimitError  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_memory_store_basic():
    store = MemoryStore(limit=3, window_ms=60000)
    results = [store.check("user1") for _ in range(4)]
    allowed_counts = sum(1 for allowed, _, _ in results if allowed)
    check("allows up to limit", allowed_counts == 3)
    check("blocks beyond limit", results[3][0] is False)
    check("remaining decrements", results[2][1] == 0)
    check("reset_ms in future", results[0][2] > 0)


def test_different_keys_independent():
    store = MemoryStore(limit=1, window_ms=60000)
    check("key A allowed", store.check("A")[0] is True)
    check("key B allowed", store.check("B")[0] is True)
    check("key A blocked after use", store.check("A")[0] is False)


def test_rate_limiter_wrapper():
    store = MemoryStore(limit=2, window_ms=60000)
    limiter = RateLimiter(store, name="login")
    check("login allowed", limiter.is_allowed("user1") is True)
    check("login allowed again", limiter.is_allowed("user1") is True)
    check("login blocked third", limiter.is_allowed("user1") is False)


def test_rate_limit_error_importable():
    check("error class exists", issubclass(RateLimitError, Exception))


if __name__ == "__main__":
    test_memory_store_basic()
    test_different_keys_independent()
    test_rate_limiter_wrapper()
    test_rate_limit_error_importable()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
