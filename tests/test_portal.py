#!/usr/bin/env python3
"""Tests for backend/portal.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from portal import student_summary, upcoming_offerings, enrollment_status, document_request_status  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_student_summary():
    student = {"student_id": "S001", "name": "Juan", "program": "BS CS",
               "year_level": 2, "college_code": "COS"}
    enrollments = [{"id": 1}, {"id": 2}]
    grades = [
        {"grade": 2.00, "units": 3},
        {"grade": 5.00, "units": 3},
        {"grade": "INC", "units": 3},
    ]
    summary = student_summary(student, enrollments, grades)
    check("passed count", summary["grades_passed"] == 1)
    check("failed count", summary["grades_failed"] == 1)
    check("incomplete count", summary["grades_incomplete"] == 1)
    check("units", summary["total_units"] == 3.0)


def test_upcoming_offerings():
    offerings = [
        {"school_year": "2026-2027", "term": 1, "day": "Wed", "start_time": "08:00"},
        {"school_year": "2026-2027", "term": 1, "day": "Mon", "start_time": "10:00"},
        {"school_year": "2026-2027", "term": 2, "day": "Mon", "start_time": "08:00"},
    ]
    rows = upcoming_offerings(offerings, "2026-2027", 1)
    check("term filter", len(rows) == 2)
    check("sorted by day", rows[0]["day"] == "Mon")


def test_enrollment_status():
    enrollments = [{"student_id": 1, "offering_id": 10, "status": "enrolled"}]
    check("found", enrollment_status(enrollments, 1, 10) == "enrolled")
    check("not found", enrollment_status(enrollments, 1, 99) is None)


def test_document_request_status():
    requests = [
        {"student_id": 1, "created_at": "2026-01-01", "status": "pending"},
        {"student_id": 1, "created_at": "2026-02-01", "status": "released"},
    ]
    rows = document_request_status(requests, 1)
    check("newest first", rows[0]["status"] == "released")


if __name__ == "__main__":
    test_student_summary()
    test_upcoming_offerings()
    test_enrollment_status()
    test_document_request_status()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
