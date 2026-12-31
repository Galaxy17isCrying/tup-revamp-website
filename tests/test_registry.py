#!/usr/bin/env python3
"""Tests for backend/registry.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from registry import (  # noqa: E402
    list_colleges, college_by_code, college_codes, is_valid_college,
    list_programs, is_valid_program, all_programs, dean_of, reload,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_colleges():
    colleges = list_colleges()
    check("six colleges", len(colleges) == 6)
    check("college codes", college_codes() == ["COE", "COS", "CIT", "CIE", "CAFA", "CLA"])
    check("COE found", college_by_code("COE") is not None)
    check("bogus none", college_by_code("ZZZ") is None)
    check("is_valid", is_valid_college("COE") is True and is_valid_college("ZZZ") is False)


def test_programs():
    check("COE programs", len(list_programs("COE")) == 8)
    check("bogus programs", list_programs("ZZZ") == [])
    check("valid program", is_valid_program("COE", "BS Civil Engineering") is True)
    check("invalid program", is_valid_program("COE", "Nonexistent") is False)
    check("all programs", len(all_programs()) > 20)


def test_dean():
    check("COE dean", dean_of("COE") == "Dr. Ramil V. Ostrante")
    check("bogus dean", dean_of("ZZZ") is None)


def test_reload():
    reload()  # should not raise
    check("after reload", len(list_colleges()) == 6)


if __name__ == "__main__":
    test_colleges()
    test_programs()
    test_dean()
    test_reload()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
