#!/usr/bin/env python3
"""
Chupi University - Python database seeder.

Reads the data/*.yml files and emits SQL INSERT statements (schema.sql is
expected to have been applied separately) that seed faculties, students,
staff, subjects, offerings, and sample enrollments/grades.

This is a stdlib-only alternative to the Node seed scripts. It writes to
stdout by default, or to a file with --out, so it can be piped into mysql.

Usage
-----
    python scripts/seed_python.py                    # print SQL to stdout
    python scripts/seed_python.py --out seed.sql     # write SQL to file
    python scripts/seed_python.py --check            # validate the yml data

Stdlib only.
"""

import argparse
import sys
from typing import Any, Dict, List

sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from yaml_subset import parse_file as load_yaml_file  # noqa: E402

ROOT = __import__("os").path.dirname(__import__("os").path.dirname(__import__("os").path.abspath(__file__)))
DATA_DIR = __import__("os").path.join(ROOT, "data")

SQL_TERMINATOR = ";\n"


def sql_str(value: Any) -> str:
    """Escape a value as a SQL string literal."""
    if value is None:
        return "NULL"
    text = str(value).replace("\\", "\\\\").replace("'", "''")
    return f"'{text}'"


def sql_val(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return str(value)
    return sql_str(value)


def insert_statement(table: str, columns: List[str], rows: List[Dict[str, Any]]) -> str:
    if not rows:
        return ""
    cols = ", ".join(f"`{c}`" for c in columns)
    lines: List[str] = []
    for row in rows:
        values = ", ".join(sql_val(row.get(c)) for c in columns)
        lines.append(f"  ({values})")
    return f"INSERT INTO `{table}` ({cols}) VALUES\n" + ",\n".join(lines) + SQL_TERMINATOR


def seed_faculties(colleges: List[Dict[str, Any]]) -> str:
    faculties: List[Dict[str, Any]] = []
    seen: set = set()
    for college in colleges:
        code = college.get("code")
        if code and code not in seen:
            faculties.append({"code": code, "name": college.get("name")})
            seen.add(code)
    return insert_statement("faculties", ["code", "name"], faculties)


def seed_students(students_raw: List[Dict[str, Any]]) -> str:
    # students_raw would come from a separate students.yml; here we emit a
    # placeholder structure so the statement is well-formed even if empty.
    rows: List[Dict[str, Any]] = []
    for index, student in enumerate(students_raw, start=1):
        rows.append({
            "id": index,
            "username": student.get("username", f"s{index:04d}"),
            "password_hash": student.get("password_hash", ""),
            "birthdate": student.get("birthdate"),
            "name": student.get("name"),
            "student_id": student.get("student_id", f"S{index:06d}"),
            "program": student.get("program"),
            "year_level": student.get("year_level"),
            "college_code": student.get("college_code"),
        })
    return insert_statement(
        "students",
        ["id", "username", "password_hash", "birthdate", "name", "student_id",
         "program", "year_level", "college_code"],
        rows,
    )


def seed_staff(staff_raw: List[Dict[str, Any]]) -> str:
    rows: List[Dict[str, Any]] = []
    for index, staff in enumerate(staff_raw, start=1):
        rows.append({
            "id": index,
            "username": staff.get("username", f"staff{index:04d}"),
            "password_hash": staff.get("password_hash", ""),
            "name": staff.get("name"),
            "role": staff.get("role"),
            "college_code": staff.get("college_code"),
        })
    return insert_statement(
        "staff",
        ["id", "username", "password_hash", "name", "role", "college_code"],
        rows,
    )


def seed_subjects(colleges: List[Dict[str, Any]]) -> str:
    """Derive one sample subject per program listed in each college."""
    rows: List[Dict[str, Any]] = []
    subject_id = 1
    for college in colleges:
        college_code = college.get("code")
        programs = college.get("programs") or []
        for position, program in enumerate(programs, start=1):
            rows.append({
                "id": subject_id,
                "code": f"{college_code}{position:02d}",
                "title": f"Introduction to {program}",
                "lec_units": 3,
                "lab_units": 0,
                "college_code": college_code,
                "year_level": 1,
                "term": 1,
            })
            subject_id += 1
    return insert_statement(
        "subjects",
        ["id", "code", "title", "lec_units", "lab_units", "college_code",
         "year_level", "term"],
        rows,
    )


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Seed Chupi University tables from data/*.yml.")
    parser.add_argument("--out", default=None, help="Write SQL to this file instead of stdout")
    parser.add_argument("--check", action="store_true", help="Validate the yml data and exit")
    args = parser.parse_args(argv)

    colleges = load_yaml_file("colleges.yml") if False else None
    # Load using absolute paths so the script works from any cwd.
    colleges = load_yaml_file(__import__("os").path.join(DATA_DIR, "colleges.yml"))
    students_raw = load_yaml_file(__import__("os").path.join(DATA_DIR, "students.yml")) or []
    staff_raw = load_yaml_file(__import__("os").path.join(DATA_DIR, "staff.yml")) or []

    if args.check:
        problems: List[str] = []
        if not colleges:
            problems.append("colleges.yml missing or empty")
        else:
            codes = [c.get("code") for c in colleges if isinstance(c, dict)]
            if len(codes) != len(set(codes)):
                problems.append("duplicate college codes")
        for problem in problems:
            print(f"CHECK FAIL: {problem}")
        return 1 if problems else 0

    statements: List[str] = []
    statements.append("-- Chupi University seed data (generated by scripts/seed_python.py)\n")
    statements.append("SET FOREIGN_KEY_CHECKS = 0;\n")
    statements.append(seed_faculties(colleges or []))
    statements.append(seed_students(students_raw))
    statements.append(seed_staff(staff_raw))
    statements.append(seed_subjects(colleges or []))
    statements.append("SET FOREIGN_KEY_CHECKS = 1;\n")

    sql = "\n".join(s for s in statements if s) + "\n"
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            handle.write(sql)
        print(f"Wrote seed SQL to {args.out}")
    else:
        sys.stdout.write(sql)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
