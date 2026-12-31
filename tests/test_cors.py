#!/usr/bin/env python3
"""Tests for backend/middleware/cors.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend", "middleware"))
from cors import cors_headers, preflight_response  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_cors_headers():
    allowed = ["https://chupi-university.example"]
    headers = cors_headers("https://chupi-university.example", allowed)
    check("allows origin", headers["Access-Control-Allow-Origin"] == "https://chupi-university.example")
    headers2 = cors_headers("https://evil.example", allowed)
    check("blocks origin", "Access-Control-Allow-Origin" not in headers2)
    check("has methods", "Access-Control-Allow-Methods" in headers2)


def test_preflight():
    headers = preflight_response(["https://a.example"], "https://a.example")
    check("preflight origin", headers["Access-Control-Allow-Origin"] == "https://a.example")
    check("preflight methods", "OPTIONS" in headers["Access-Control-Allow-Methods"])


if __name__ == "__main__":
    test_cors_headers()
    test_preflight()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
