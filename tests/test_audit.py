#!/usr/bin/env python3
"""Tests for backend/audit.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from audit import (  # noqa: E402
    make_record, validate_actor, validate_action, validate_detail,
    make_sql_params, is_auditable_action, summarize, MAX_ACTOR_LEN,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_make_record():
    record = make_record("jdoe", "student_login", "from 127.0.0.1")
    check("record fields", set(record) == {"actor", "action", "detail", "created_at"})
    check("actor", record["actor"] == "jdoe")
    check("action normalized", record["action"] == "student_login")
    check("detail", record["detail"] == "from 127.0.0.1")
    check("created_at present", record["created_at"].endswith("+00:00"))


def test_validation():
    check("actor trimmed", validate_actor("  jdoe  ") == "jdoe")
    try:
        validate_actor("x" * (MAX_ACTOR_LEN + 1))
        check("actor too long raised", False)
    except ValueError:
        check("actor too long raised", True)
    check("action normalized", validate_action("Student Login") == "student_login")
    check("detail truncated long", len(validate_detail("x" * 300)) == 255)
    check("detail none", validate_detail(None) == "")


def test_sql_params():
    record = make_record("jdoe", "student_login", "ok")
    params = make_sql_params(record)
    check("params tuple", params == ("jdoe", "student_login", "ok"))


def test_is_auditable():
    check("known action", is_auditable_action("grade_sheet_approved") is True)
    check("unknown action", is_auditable_action("not_an_action") is False)


def test_summarize():
    records = [
        {"action": "student_login"}, {"action": "student_login"},
        {"action": "staff_login"},
    ]
    counts = summarize(records)
    check("summary counts", counts == {"student_login": 2, "staff_login": 1})


if __name__ == "__main__":
    test_make_record()
    test_validation()
    test_sql_params()
    test_is_auditable()
    test_summarize()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
