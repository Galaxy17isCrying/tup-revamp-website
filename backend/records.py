#!/usr/bin/env python3
"""
Chupi University - academic records (backend, Python).

Stateless helpers for grades, enrollments, offerings, and transcript-style
computation. Mirrors the rules enforced by the Node API (grade scale,
grade-sheet workflow, enrollment uniqueness) so Python tooling can compute
the same results.

Grades use the Philippine 4.00 scale: 1.00-3.00 passing (0.25 increments),
5.00 failing, plus INC / DRP status markers.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Grade scale
# ---------------------------------------------------------------------------

# Valid grades: 1.00, 1.25, ..., 3.00 (passing), 5.00 (fail), INC, DRP.
_PASSING_GRADES = {round(1.00 + 0.25 * i, 2) for i in range(9)}   # 1.00..3.00
VALID_GRADES = _PASSING_GRADES | {5.00, "INC", "DRP"}

# Grade -> grade points (used for GPA). INC/DRP carry no points.
GRADE_POINTS = {g: round(4.0 - 0.25 * i, 2) for i, g in enumerate(sorted(_PASSING_GRADES))}
GRADE_POINTS[5.00] = 0.00


def is_valid_grade(grade: Any) -> bool:
    if isinstance(grade, str):
        return grade in ("INC", "DRP")
    try:
        value = round(float(grade), 2)
    except (TypeError, ValueError):
        return False
    return value in _PASSING_GRADES or value == 5.00


def normalize_grade(grade: Any) -> Optional[Any]:
    """Return a canonical grade value, or None if invalid."""
    if isinstance(grade, str):
        if grade in ("INC", "DRP"):
            return grade
        try:
            value = round(float(grade), 2)
        except (TypeError, ValueError):
            return None
    else:
        try:
            value = round(float(grade), 2)
        except (TypeError, ValueError):
            return None
    return value if value in _PASSING_GRADES or value == 5.00 else None


def grade_points(grade: Any) -> Optional[float]:
    """Grade points for a passing grade; None for INC/DRP/invalid."""
    if isinstance(grade, str):
        return None
    try:
        value = round(float(grade), 2)
    except (TypeError, ValueError):
        return None
    return GRADE_POINTS.get(value)


def is_passing(grade: Any) -> bool:
    if isinstance(grade, str):
        return False  # INC and DRP are not passing grades
    try:
        value = round(float(grade), 2)
    except (TypeError, ValueError):
        return False
    return value in _PASSING_GRADES


# ---------------------------------------------------------------------------
# Enrollment & offering helpers
# ---------------------------------------------------------------------------

def can_enroll(offering: Dict[str, Any], enrolled_count: int,
               already_enrolled: bool = False) -> Tuple[bool, Optional[str]]:
    """Return (allowed, reason) for enrolling a student in an offering."""
    if already_enrolled:
        return False, "student is already enrolled in this offering"
    if enrolled_count >= int(offering.get("capacity", 0)):
        return False, "offering is at full capacity"
    return True, None


def offering_conflict(existing_offerings: List[Dict[str, Any]],
                      new_offering: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Return offerings that conflict (same teacher, day, and overlapping time)."""
    conflicts: List[Dict[str, Any]] = []
    new_day = new_offering.get("day")
    new_start = _to_minutes(new_offering.get("start_time"))
    new_end = _to_minutes(new_offering.get("end_time"))
    if new_start is None or new_end is None:
        return conflicts
    for offering in existing_offerings:
        if offering.get("day") != new_day:
            continue
        start = _to_minutes(offering.get("start_time"))
        end = _to_minutes(offering.get("end_time"))
        if start is None or end is None:
            continue
        # Overlap if intervals intersect.
        if new_start < end and start < new_end:
            conflicts.append(offering)
    return conflicts


def _to_minutes(value: Any) -> Optional[int]:
    if not isinstance(value, str):
        return None
    parts = value.split(":")
    if len(parts) != 2:
        return None
    try:
        return int(parts[0]) * 60 + int(parts[1])
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# Grade sheet workflow
# ---------------------------------------------------------------------------

GRADE_SHEET_STATUSES = ("open", "submitted", "approved", "returned", "final")
GRADE_SHEET_TRANSITIONS = {
    "open": {"submit": "submitted"},
    "submitted": {"approve": "approved", "return": "returned"},
    "returned": {"resubmit": "submitted"},
    "approved": {"finalize": "final"},
    "final": {},
}


def next_grade_sheet_status(current: str, action: str) -> Optional[str]:
    return GRADE_SHEET_TRANSITIONS.get(current, {}).get(action)


def is_final_grade_sheet(status: str) -> bool:
    return status == "final"


# ---------------------------------------------------------------------------
# GPA / transcript computation
# ---------------------------------------------------------------------------

class EnrollmentRecord:
    """A single graded enrollment used for GPA/transcript computation."""

    def __init__(self, subject_code: str, subject_title: str, units: float,
                 grade: Any, year_level: int, term: int, school_year: str):
        self.subject_code = subject_code
        self.subject_title = subject_title
        self.units = float(units or 0)
        self.grade = grade
        self.year_level = int(year_level or 0)
        self.term = int(term or 0)
        self.school_year = school_year

    def passed(self) -> bool:
        return is_passing(self.grade)

    def points(self) -> Optional[float]:
        return grade_points(self.grade)

    def quality_points(self) -> Optional[float]:
        """grade points * units, or None if the grade carries no points."""
        p = self.points()
        if p is None:
            return None
        return round(p * self.units, 4)


def compute_gpa(records: List[EnrollmentRecord]) -> Dict[str, Any]:
    """Compute GPA from graded enrollment records.

    Only records with passing grades (1.00-3.00) count toward units and
    quality points. INC/DRP records are reported separately and excluded.
    """
    total_units = 0.0
    total_quality = 0.0
    completed = 0
    incomplete: List[str] = []
    failed: List[str] = []

    for record in records:
        if record.grade in ("INC", "DRP"):
            incomplete.append(record.subject_code)
            continue
        if record.grade == 5.00:
            failed.append(record.subject_code)
            continue
        if is_passing(record.grade):
            total_units += record.units
            total_quality += record.quality_points() or 0.0
            completed += 1

    gpa = round(total_quality / total_units, 4) if total_units > 0 else None
    return {
        "gpa": gpa,
        "total_units": round(total_units, 4),
        "completed": completed,
        "incomplete": incomplete,
        "failed": failed,
        "graduated": total_units > 0 and not incomplete and not failed,
    }


def transcript_lines(records: List[EnrollmentRecord]) -> List[Dict[str, Any]]:
    """Return transcript-style rows sorted by school year, term, subject code."""
    rows = []
    for record in records:
        rows.append({
            "school_year": record.school_year,
            "term": record.term,
            "year_level": record.year_level,
            "subject_code": record.subject_code,
            "subject_title": record.subject_title,
            "units": record.units,
            "grade": record.grade,
            "points": record.points(),
            "passed": record.passed(),
        })
    rows.sort(key=lambda r: (r["school_year"], r["term"], r["subject_code"]))
    return rows


__all__ = [
    "VALID_GRADES", "is_valid_grade", "normalize_grade", "grade_points",
    "is_passing", "can_enroll", "offering_conflict", "GRADE_SHEET_STATUSES",
    "next_grade_sheet_status", "is_final_grade_sheet", "EnrollmentRecord",
    "compute_gpa", "transcript_lines",
]
