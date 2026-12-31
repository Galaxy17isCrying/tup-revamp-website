#!/usr/bin/env python3
"""
Chupi University - data export (backend, Python).

Exports the content payload and common report tables to JSON or CSV. These
are stateless helpers: they accept data structures and return formatted
strings or write to a file. Intended for registrar/reporting scripts and for
preparing payloads that the Python backup server can serve.

Stdlib only.
"""

from __future__ import annotations

import csv
import io
import json
import os
from typing import Any, Dict, Iterable, List, Optional

try:  # pragma: no cover - optional, used only when imported by the backup server
    from content_service import content_payload as _content_payload  # noqa: F401
except Exception:  # pragma: no cover
    _content_payload = None


def export_json(data: Any, pretty: bool = True) -> str:
    """Serialize ``data`` to a JSON string."""
    if pretty:
        return json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def export_csv(rows: Iterable[Dict[str, Any]],
               columns: Optional[List[str]] = None) -> str:
    """Serialize a list of dicts to a CSV string.

    If ``columns`` is omitted, the union of all keys (in first-seen order)
    is used. Missing values are written as empty strings.
    """
    rows = list(rows)
    if not rows:
        return ""
    if columns is None:
        columns = []
        seen = set()
        for row in rows:
            for key in row.keys():
                if key not in seen:
                    seen.add(key)
                    columns.append(key)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        writer.writerow({k: ("" if row.get(k) is None else row.get(k)) for k in columns})
    return buffer.getvalue()


def content_export(pretty: bool = True) -> str:
    """Export the full site content payload as JSON (mirrors /api/content)."""
    if _content_payload is not None:
        data = _content_payload()
    else:  # pragma: no cover - fallback when content_service is unavailable
        data = {"backup": True, "server": "python-export", "note": "content_service unavailable"}
    return export_json(data, pretty=pretty)


def students_csv(students: Iterable[Dict[str, Any]]) -> str:
    """Export a student list to CSV with a stable column order."""
    columns = [
        "id", "username", "student_id", "name", "program",
        "year_level", "college_code", "birthdate", "disabled_at",
    ]
    return export_csv(students, columns)


def grades_csv(grades: Iterable[Dict[str, Any]]) -> str:
    """Export grade rows to CSV with a stable column order."""
    columns = [
        "enrollment_id", "subject_code", "subject_title", "units",
        "grade", "points", "graded_at",
    ]
    return export_csv(grades, columns)


def write_file(path: str, text: str) -> None:
    """Write text to ``path``, creating parent directories as needed."""
    directory = os.path.dirname(path) if os.path.dirname(path) else "."
    if directory and not os.path.isdir(directory):
        os.makedirs(directory, exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(text)


__all__ = [
    "export_json", "export_csv", "content_export", "students_csv",
    "grades_csv", "write_file",
]
