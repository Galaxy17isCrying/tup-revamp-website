#!/usr/bin/env python3
"""Tests for backend/records.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from records import (  # noqa: E402
    is_valid_grade, normalize_grade, grade_points, is_passing,
    can_enroll, offering_conflict, next_grade_sheet_status, is_final_grade_sheet,
    EnrollmentRecord, compute_gpa, transcript_lines,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_grades():
    check("1.00 valid", is_valid_grade(1.00) is True)
    check("3.00 valid", is_valid_grade(3.00) is True)
    check("5.00 valid", is_valid_grade(5.00) is True)
    check("INC valid", is_valid_grade("INC") is True)
    check("4.00 invalid", is_valid_grade(4.00) is False)
    check("3.50 invalid", is_valid_grade(3.50) is False)
    check("normalize str", normalize_grade("2.50") == 2.5)
    check("normalize INC", normalize_grade("INC") == "INC")
    check("normalize bad", normalize_grade("nope") is None)
    check("points 1.00", grade_points(1.00) == 4.0)
    check("points 2.00", grade_points(2.00) == 3.0)
    check("points INC None", grade_points("INC") is None)
    check("passing 2.00", is_passing(2.00) is True)
    check("passing 5.00 false", is_passing(5.00) is False)
    check("passing INC false", is_passing("INC") is False)


def test_enrollment():
    offering = {"capacity": 40}
    check("can enroll", can_enroll(offering, 5)[0] is True)
    check("full", can_enroll(offering, 40)[0] is False)
    check("already enrolled", can_enroll(offering, 5, already_enrolled=True)[0] is False)

    existing = [
        {"day": "Mon", "start_time": "08:00", "end_time": "10:00"},
        {"day": "Mon", "start_time": "10:30", "end_time": "12:00"},
        {"day": "Tue", "start_time": "08:00", "end_time": "10:00"},
    ]
    new = {"day": "Mon", "start_time": "09:00", "end_time": "10:00"}  # overlaps first only
    conflicts = offering_conflict(existing, new)
    check("conflict detected", len(conflicts) == 1)
    new2 = {"day": "Mon", "start_time": "10:00", "end_time": "10:30"}  # no overlap (gap)
    check("no conflict gap", len(offering_conflict(existing, new2)) == 0)
    new3 = {"day": "Tue", "start_time": "09:00", "end_time": "10:30"}  # overlaps Tue
    check("conflict other day", len(offering_conflict(existing, new3)) == 1)


def test_grade_sheet():
    check("open->submitted", next_grade_sheet_status("open", "submit") == "submitted")
    check("submitted->approved", next_grade_sheet_status("submitted", "approve") == "approved")
    check("submitted->returned", next_grade_sheet_status("submitted", "return") == "returned")
    check("final no transition", next_grade_sheet_status("final", "approve") is None)
    check("is_final", is_final_grade_sheet("final") is True)
    check("not final", is_final_grade_sheet("open") is False)


def test_gpa():
    records = [
        EnrollmentRecord("CS101", "Intro CS", 3, 2.00, 1, 1, "2026-2027"),
        EnrollmentRecord("MATH101", "Algebra", 3, 1.75, 1, 1, "2026-2027"),
        EnrollmentRecord("ENG101", "English", 3, 5.00, 1, 1, "2026-2027"),
        EnrollmentRecord("SCI101", "Science", 3, "INC", 1, 1, "2026-2027"),
    ]
    result = compute_gpa(records)
    # quality: 3.0*3 + 3.25*3 = 9 + 9.75 = 18.75; units: 3+3 = 6; gpa = 3.125
    check("gpa value", result["gpa"] == 3.125)
    check("gpa units", result["total_units"] == 6.0)
    check("gpa completed", result["completed"] == 2)
    check("gpa failed", "MATH101" not in result["failed"] and "CS101" not in result["failed"])
    check("gpa failed list", result["failed"] == ["ENG101"])
    check("gpa incomplete", result["incomplete"] == ["SCI101"])

    result = compute_gpa([])
    check("empty gpa None", result["gpa"] is None)
    check("empty graduated False", result["graduated"] is False)


def test_transcript():
    records = [
        EnrollmentRecord("CS101", "Intro CS", 3, 2.00, 1, 1, "2026-2027"),
        EnrollmentRecord("MATH101", "Algebra", 3, 1.75, 1, 1, "2026-2027"),
    ]
    lines = transcript_lines(records)
    check("transcript sorted", lines[0]["subject_code"] == "CS101")
    check("transcript rows", len(lines) == 2)
    check("transcript points", lines[0]["points"] == 3.0)  # grade points for 2.00


if __name__ == "__main__":
    test_grades()
    test_enrollment()
    test_grade_sheet()
    test_gpa()
    test_transcript()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
