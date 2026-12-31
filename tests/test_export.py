#!/usr/bin/env python3
"""Tests for backend/export.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from export import export_json, export_csv, students_csv, grades_csv  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_export_json():
    data = {"name": "Chupi", "count": 3}
    text = export_json(data)
    check("json is object", '"name": "Chupi"' in text)
    check("json ends newline", text.endswith("\n"))
    compact = export_json(data, pretty=False)
    check("compact no spaces", ": " not in compact)


def test_export_csv():
    rows = [
        {"name": "A", "score": 90},
        {"name": "B", "score": 80, "extra": "x"},
    ]
    text = export_csv(rows)
    check("csv header", "name,score" in text)
    check("csv rows", text.count("\n") == 3)  # header + 2 rows + trailing newline


def test_export_csv_columns():
    rows = [{"b": 2, "a": 1}]
    text = export_csv(rows, columns=["a", "b"])
    check("column order", text.splitlines()[0] == "a,b")


def test_students_csv():
    students = [{"id": 1, "username": "s1", "student_id": "S001", "name": "One",
                 "program": "BS CS", "year_level": 1, "college_code": "COS",
                 "birthdate": "2000-01-01"}]
    text = students_csv(students)
    check("students header", "student_id" in text and "program" in text)
    check("students row", "S001" in text)


def test_grades_csv():
    grades = [{"enrollment_id": 5, "subject_code": "CS101", "subject_title": "CS",
               "units": 3, "grade": 2.0, "points": 6.0, "graded_at": "2026-01-01"}]
    text = grades_csv(grades)
    check("grades header", "enrollment_id,subject_code" in text)
    check("grades row", "CS101" in text)


if __name__ == "__main__":
    test_export_json()
    test_export_csv()
    test_export_csv_columns()
    test_students_csv()
    test_grades_csv()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
