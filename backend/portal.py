#!/usr/bin/env python3
"""
Chupi University - student portal helpers (backend, Python).

Helpers for student-facing portal features: enrollment summaries, grade
views, and document request status. Mirrors the data the Node student routes
serve (backend/student.mjs), so Python tooling can produce the same views.

Pure standard library, stateless.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from records import is_passing, normalize_grade  # noqa: E402


def student_summary(student: Dict[str, Any],
                    enrollments: List[Dict[str, Any]],
                    grades: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Build a summary view for a student's portal dashboard."""
    passed = 0
    failed = 0
    incomplete = 0
    total_units = 0
    for grade in grades:
        g = normalize_grade(grade.get("grade"))
        if g in ("INC", "DRP"):
            incomplete += 1
        elif g == 5.00:
            failed += 1
        elif is_passing(g):
            passed += 1
            total_units += float(grade.get("units") or 0)
    return {
        "student_id": student.get("student_id"),
        "name": student.get("name"),
        "program": student.get("program"),
        "year_level": student.get("year_level"),
        "college_code": student.get("college_code"),
        "total_enrollments": len(enrollments),
        "grades_passed": passed,
        "grades_failed": failed,
        "grades_incomplete": incomplete,
        "total_units": total_units,
    }


def upcoming_offerings(offerings: List[Dict[str, Any]],
                       school_year: str,
                       term: int,
                       limit: int = 10) -> List[Dict[str, Any]]:
    """Return offerings for a term, sorted by day and start time."""
    days = {"Mon": 1, "Tue": 2, "Wed": 3, "Thu": 4, "Fri": 5, "Sat": 6, "Sun": 7}
    rows = [o for o in offerings
            if o.get("school_year") == school_year and o.get("term") == term]
    rows.sort(key=lambda o: (days.get(o.get("day"), 9), o.get("start_time", "")))
    return rows[:limit]


def enrollment_status(enrollments: List[Dict[str, Any]],
                      student_id: int,
                      offering_id: int) -> Optional[str]:
    """Return the enrollment status for a student in an offering, or None."""
    for e in enrollments:
        if e.get("student_id") == student_id and e.get("offering_id") == offering_id:
            return e.get("status")
    return None


def document_request_status(requests: List[Dict[str, Any]],
                            student_id: int) -> List[Dict[str, Any]]:
    """Return a student's document requests, newest first."""
    rows = [r for r in requests if r.get("student_id") == student_id]
    rows.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return rows


__all__ = [
    "student_summary", "upcoming_offerings", "enrollment_status",
    "document_request_status",
]
