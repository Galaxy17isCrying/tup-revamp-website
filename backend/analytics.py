#!/usr/bin/env python3
"""
Chupi University - analytics & standings (backend, Python).

Stateless computations for college standings, term statistics, and simple
admissions analytics. Mirrors the data consumed by the Node staff dashboards
so the same figures can be reproduced by Python tooling and reports.

All functions accept plain Python collections and return new dictionaries -
no database access, no mutation of inputs.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------------------
# College standings
# ---------------------------------------------------------------------------

def college_standing(colleges: List[Dict[str, Any]],
                     metric: str = "programs") -> List[Dict[str, Any]]:
    """Rank colleges by a simple metric.

    Supported metrics: "programs" (number of programs), "history" (number of
    history entries), "officials" (number of officials). Returns a new list
    sorted descending with a ``rank`` field added to each entry (ties share
    the same rank).
    """
    if metric not in ("programs", "history", "officials"):
        raise ValueError(f"unsupported metric: {metric!r}")

    rows: List[Dict[str, Any]] = []
    for college in colleges:
        value = len(college.get(metric) or [])
        rows.append({
            "code": college.get("code"),
            "name": college.get("name"),
            "metric": metric,
            "value": value,
        })

    rows.sort(key=lambda r: r["value"], reverse=True)

    ranked: List[Dict[str, Any]] = []
    prev_value: Optional[int] = None
    prev_rank = 0
    for index, row in enumerate(rows, start=1):
        if row["value"] != prev_value:
            rank = index
        else:
            rank = prev_rank
        ranked.append({**row, "rank": rank})
        prev_value = row["value"]
        prev_rank = rank
    return ranked


# ---------------------------------------------------------------------------
# Term statistics
# ---------------------------------------------------------------------------

def term_stats(enrollments: List[Dict[str, Any]],
               students: List[Dict[str, Any]],
               school_year: Optional[str] = None,
               term: Optional[int] = None) -> Dict[str, Any]:
    """Aggregate enrollment statistics for a term."""
    filtered = list(enrollments)
    if school_year is not None:
        filtered = [e for e in filtered if e.get("school_year") == school_year]
    if term is not None:
        filtered = [e for e in filtered if e.get("term") == term]

    student_ids = {e.get("student_id") for e in filtered}
    student_set = {s.get("id") or s.get("student_id") for s in students}
    unique_students = len(student_ids & student_set) if student_set else len(student_ids)

    by_college: Dict[str, int] = {}
    by_program: Dict[str, int] = {}
    by_year: Dict[int, int] = {}
    for e in filtered:
        college = e.get("college_code") or "unknown"
        program = e.get("program") or "unknown"
        year = e.get("year_level")
        by_college[college] = by_college.get(college, 0) + 1
        by_program[program] = by_program.get(program, 0) + 1
        if isinstance(year, int):
            by_year[year] = by_year.get(year, 0) + 1

    return {
        "school_year": school_year,
        "term": term,
        "total_enrollments": len(filtered),
        "unique_students": unique_students,
        "by_college": dict(sorted(by_college.items())),
        "by_program": dict(sorted(by_program.items())),
        "by_year_level": dict(sorted(by_year.items())),
    }


# ---------------------------------------------------------------------------
# Admissions analytics
# ---------------------------------------------------------------------------

def admissions_funnel(applications: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Count applications by status for a funnel view."""
    counts: Dict[str, int] = {}
    for application in applications:
        status = application.get("status", "unknown")
        counts[status] = counts.get(status, 0) + 1
    total = len(applications)
    ordered = [
        "draft", "submitted", "exam_scheduled", "exam_passed", "exam_failed",
        "requirements_review", "qualified", "enrolled", "cancelled",
    ]
    funnel = [
        {"status": s, "count": counts.get(s, 0)}
        for s in ordered
    ]
    return {
        "total": total,
        "by_status": dict(sorted(counts.items())),
        "funnel": funnel,
        "conversion_rate": round(counts.get("enrolled", 0) / total * 100, 2) if total else 0.0,
    }


def applications_by_program(applications: List[Dict[str, Any]]) -> Dict[str, int]:
    """Count applications per preferred program."""
    counts: Dict[str, int] = {}
    for application in applications:
        program = application.get("preferred_program") or "unspecified"
        counts[program] = counts.get(program, 0) + 1
    return dict(sorted(counts.items(), key=lambda kv: kv[1], reverse=True))


# ---------------------------------------------------------------------------
# Simple reporting helpers
# ---------------------------------------------------------------------------

def percentile(sorted_values: List[float], pct: float) -> Optional[float]:
    """Return the pct-th percentile (0-100) of a sorted list of numbers."""
    if not sorted_values:
        return None
    pct = max(0.0, min(100.0, float(pct)))
    values = sorted(sorted_values)
    k = (len(values) - 1) * (pct / 100.0)
    f = int(k)
    c = min(f + 1, len(values) - 1)
    if f == c:
        return values[f]
    return values[f] + (values[c] - values[f]) * (k - f)


def average(values: List[float]) -> Optional[float]:
    values = [float(v) for v in values if v is not None]
    if not values:
        return None
    return round(sum(values) / len(values), 4)


__all__ = [
    "college_standing", "term_stats", "admissions_funnel",
    "applications_by_program", "percentile", "average",
]
