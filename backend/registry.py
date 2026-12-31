#!/usr/bin/env python3
"""
Chupi University - college/program registry (backend, Python).

A read-only registry of colleges, programs, and officials derived from
data/colleges.yml. Used by the Python backup server, WSGI content service,
and admin tooling to look up programs and validate college codes.

Stdlib only.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

sys_path = __import__("os").path.join(
    __import__("os").path.dirname(__import__("os").path.abspath(__file__)),
    "scripts",
)
if sys_path not in __import__("sys").path:
    __import__("sys").path.insert(0, sys_path)
from yaml_subset import parse_file as _parse_file  # noqa: E402

ROOT = __import__("os").path.dirname(__import__("os").path.dirname(
    __import__("os").path.abspath(__file__)))
COLLEGES_FILE = __import__("os").path.join(ROOT, "data", "colleges.yml")

_colleges_cache: Optional[List[Dict[str, Any]]] = None


def _colleges() -> List[Dict[str, Any]]:
    global _colleges_cache
    if _colleges_cache is None:
        _colleges_cache = _parse_file(COLLEGES_FILE) or []
    return _colleges_cache


def reload() -> None:
    global _colleges_cache
    _colleges_cache = None


def list_colleges() -> List[Dict[str, Any]]:
    return list(_colleges())


def college_by_code(code: str) -> Optional[Dict[str, Any]]:
    for college in _colleges():
        if college.get("code") == code:
            return college
    return None


def college_codes() -> List[str]:
    return [c.get("code") for c in _colleges() if c.get("code")]


def is_valid_college(code: str) -> bool:
    return code in college_codes()


def list_programs(college_code: str) -> List[str]:
    college = college_by_code(college_code)
    if not college:
        return []
    return list(college.get("programs") or [])


def is_valid_program(college_code: str, program: str) -> bool:
    return program in list_programs(college_code)


def all_programs() -> List[Dict[str, Any]]:
    """Return every program with its college code attached."""
    result: List[Dict[str, Any]] = []
    for college in _colleges():
        code = college.get("code")
        for program in college.get("programs") or []:
            result.append({"college_code": code, "college_name": college.get("name"),
                           "program": program})
    return result


def dean_of(college_code: str) -> Optional[str]:
    college = college_by_code(college_code)
    return college.get("dean") if college else None


__all__ = [
    "list_colleges", "college_by_code", "college_codes", "is_valid_college",
    "list_programs", "is_valid_program", "all_programs", "dean_of", "reload",
]
