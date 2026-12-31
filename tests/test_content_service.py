#!/usr/bin/env python3
"""Tests for backend/content_service.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from content_service import ContentService, content_payload, colleges  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_service():
    svc = ContentService(os.path.join(os.path.dirname(__file__), "..", "data"))
    check("colleges count", len(svc.colleges()) == 6)
    check("COE lookup", svc.college_by_code("COE") is not None)
    check("bogus none", svc.college_by_code("ZZZ") is None)
    check("term", svc.term_info().get("sy") == "2026-2027")
    check("advisory", len(svc.advisory()) >= 1)


def test_payload_shape():
    payload = content_payload()
    check("backup flag", payload.get("backup") is True)
    check("six colleges", len(payload.get("colleges", [])) == 6)
    check("announcements", isinstance(payload.get("announcements"), list))
    check("nav", isinstance(payload.get("nav"), list))


def test_module_colleges():
    check("module colleges", len(colleges()) == 6)


if __name__ == "__main__":
    test_service()
    test_payload_shape()
    test_module_colleges()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
