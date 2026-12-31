#!/usr/bin/env python3
"""Tests for backend/reports.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from reports import enrollment_summary, admissions_summary, document_request_summary  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_enrollment_summary():
    enrollments = [
        {"school_year": "2026-2027", "term": 1, "college_code": "COE", "program": "BS CE"},
        {"school_year": "2026-2027", "term": 1, "college_code": "COE", "program": "BS EE"},
        {"school_year": "2026-2027", "term": 2, "college_code": "COS", "program": "BS CS"},
    ]
    text = enrollment_summary(enrollments, "2026-2027", 1)
    check("has title", "Enrollment Summary" in text)
    check("has total", "Total enrollments: 2" in text)
    check("has college", "COE: 2" in text)
    check("excludes other term", "BS CS" not in text)


def test_admissions_summary():
    apps = [{"status": "submitted"}, {"status": "submitted"}, {"status": "enrolled"}]
    text = admissions_summary(apps)
    check("has total", "Total applications: 3" in text)
    check("conversion", "Enrollment conversion: 33.33%" in text)


def test_document_request_summary():
    reqs = [{"status": "pending"}, {"status": "released"}, {"status": "released"}]
    text = document_request_summary(reqs)
    check("has total", "Total requests: 3" in text)
    check("has released", "released: 2" in text)


if __name__ == "__main__":
    test_enrollment_summary()
    test_admissions_summary()
    test_document_request_summary()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
