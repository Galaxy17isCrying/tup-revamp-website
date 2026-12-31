#!/usr/bin/env python3
"""Tests for backend/analytics.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from analytics import (  # noqa: E402
    college_standing, term_stats, admissions_funnel, applications_by_program,
    percentile, average,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_college_standing():
    colleges = [
        {"code": "COE", "name": "Engineering", "programs": [1, 2, 3]},
        {"code": "COS", "name": "Science", "programs": [1, 2]},
        {"code": "CIT", "name": "Tech", "programs": [1, 2, 3, 4]},
    ]
    ranked = college_standing(colleges, "programs")
    check("ranked descending", ranked[0]["value"] >= ranked[1]["value"] >= ranked[2]["value"])
    check("CIT first", ranked[0]["code"] == "CIT")
    check("has rank field", all("rank" in r for r in ranked))
    try:
        college_standing(colleges, "bogus")
        check("bad metric raised", False)
    except ValueError:
        check("bad metric raised", True)


def test_term_stats():
    enrollments = [
        {"student_id": 1, "college_code": "COE", "program": "BS CE", "year_level": 1,
         "school_year": "2026-2027", "term": 1},
        {"student_id": 2, "college_code": "COE", "program": "BS CE", "year_level": 1,
         "school_year": "2026-2027", "term": 1},
        {"student_id": 3, "college_code": "COS", "program": "BS CS", "year_level": 2,
         "school_year": "2026-2027", "term": 2},
    ]
    students = [{"id": 1}, {"id": 2}, {"id": 3}]
    stats = term_stats(enrollments, students, "2026-2027", 1)
    check("term filter", stats["total_enrollments"] == 2)
    check("unique students", stats["unique_students"] == 2)
    check("by college", stats["by_college"].get("COE") == 2)
    check("by year level", stats["by_year_level"].get(1) == 2)


def test_admissions_funnel():
    apps = [
        {"status": "submitted"}, {"status": "submitted"},
        {"status": "exam_passed"}, {"status": "enrolled"},
        {"status": "cancelled"},
    ]
    funnel = admissions_funnel(apps)
    check("funnel total", funnel["total"] == 5)
    check("by status submitted", funnel["by_status"]["submitted"] == 2)
    check("conversion", funnel["conversion_rate"] == 20.0)
    check("funnel list", len(funnel["funnel"]) == 9)


def test_applications_by_program():
    apps = [
        {"preferred_program": "BS CS"}, {"preferred_program": "BS CS"},
        {"preferred_program": "BS CE"}, {"preferred_program": None},
    ]
    counts = applications_by_program(apps)
    check("CS top", counts.get("BS CS") == 2)
    check("unspecified bucket", counts.get("unspecified") == 1)


def test_percentile_average():
    check("percentile 50", percentile([1, 2, 3, 4, 5], 50) == 3)
    check("percentile 100", percentile([1, 2, 3, 4, 5], 100) == 5)
    check("percentile empty", percentile([], 50) is None)
    check("average", average([1, 2, 3, 4]) == 2.5)
    check("average empty", average([]) is None)


if __name__ == "__main__":
    test_college_standing()
    test_term_stats()
    test_admissions_funnel()
    test_applications_by_program()
    test_percentile_average()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
