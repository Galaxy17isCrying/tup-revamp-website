#!/usr/bin/env python3
"""
Chupi University - reports (backend, Python).

Report generators for registrar and admissions summaries. These are
stateless: they accept data structures and return formatted text reports.
Intended for cron jobs, CLI tooling, and the Python backup system.

Stdlib only.
"""

from __future__ import annotations

from typing import Any, Dict, List


def enrollment_summary(enrollments: List[Dict[str, Any]],
                       school_year: str,
                       term: int) -> str:
    """Render a plain-text enrollment summary for a term."""
    rows = [e for e in enrollments
            if e.get("school_year") == school_year and e.get("term") == term]
    by_college: Dict[str, int] = {}
    by_program: Dict[str, int] = {}
    for e in rows:
        by_college[e.get("college_code", "unknown")] = \
            by_college.get(e.get("college_code", "unknown"), 0) + 1
        by_program[e.get("program", "unknown")] = \
            by_program.get(e.get("program", "unknown"), 0) + 1

    lines: List[str] = []
    lines.append(f"Enrollment Summary - {school_year} Term {term}")
    lines.append("=" * 50)
    lines.append(f"Total enrollments: {len(rows)}")
    lines.append("")
    lines.append("By College:")
    for college in sorted(by_college):
        lines.append(f"  {college}: {by_college[college]}")
    lines.append("")
    lines.append("By Program:")
    for program in sorted(by_program):
        lines.append(f"  {program}: {by_program[program]}")
    lines.append("")
    return "\n".join(lines)


def admissions_summary(applications: List[Dict[str, Any]]) -> str:
    """Render a plain-text admissions funnel summary."""
    counts: Dict[str, int] = {}
    for a in applications:
        counts[a.get("status", "unknown")] = counts.get(a.get("status", "unknown"), 0) + 1
    total = len(applications)
    lines: List[str] = []
    lines.append("Admissions Summary")
    lines.append("=" * 50)
    lines.append(f"Total applications: {total}")
    lines.append("")
    order = ["draft", "submitted", "exam_scheduled", "exam_passed", "exam_failed",
             "requirements_review", "qualified", "enrolled", "cancelled"]
    for status in order:
        if status in counts:
            lines.append(f"  {status}: {counts[status]}")
    for status in sorted(counts):
        if status not in order:
            lines.append(f"  {status}: {counts[status]}")
    enrolled = counts.get("enrolled", 0)
    rate = round(enrolled / total * 100, 2) if total else 0.0
    lines.append(f"Enrollment conversion: {rate}%")
    lines.append("")
    return "\n".join(lines)


def document_request_summary(requests: List[Dict[str, Any]]) -> str:
    """Render a plain-text document request summary."""
    counts: Dict[str, int] = {}
    for r in requests:
        counts[r.get("status", "unknown")] = counts.get(r.get("status", "unknown"), 0) + 1
    lines: List[str] = []
    lines.append("Document Request Summary")
    lines.append("=" * 50)
    lines.append(f"Total requests: {len(requests)}")
    lines.append("")
    for status in ("pending", "processing", "ready", "released", "rejected"):
        if status in counts:
            lines.append(f"  {status}: {counts[status]}")
    lines.append("")
    return "\n".join(lines)


__all__ = [
    "enrollment_summary", "admissions_summary", "document_request_summary",
]
