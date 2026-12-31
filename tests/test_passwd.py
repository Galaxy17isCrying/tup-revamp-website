#!/usr/bin/env python3
"""Tests for backend/passwd.py (password hashing and policy)."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from passwd import (  # noqa: E402
    hash_password, verify_password, needs_rehash, password_errors,
    strong_password, is_common_password, password_strength_report,
    PasswordHistory,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_hash_verify():
    encoded = hash_password("Str0ng!PassWord")
    check("hash format", encoded.startswith("pbkdf2$") and encoded.count("$") == 3)
    check("verify correct", verify_password("Str0ng!PassWord", encoded) is True)
    check("verify wrong", verify_password("Wrong!PassWord", encoded) is False)
    check("verify empty", verify_password("", encoded) is False)
    check("verify malformed", verify_password("x", "not-a-hash") is False)
    check("needs_rehash false", needs_rehash(encoded) is False)
    check("needs_rehash old", needs_rehash("pbkdf2$1000$salt$hash") is True)


def test_policy():
    check("strong ok", strong_password("Abcdef12345!") is True)
    check("strong short", strong_password("Ab1!") is False)
    check("strong no symbol", strong_password("Abcdef123") is False)
    check("errors empty", password_errors("") == ["password is required"])
    e = password_errors("weak")
    check("errors weak", "at least 10 characters" in " ".join(e))
    e = password_errors("ALLCAPS12345!")
    check("errors no lowercase", "lowercase" in " ".join(e))


def test_common():
    check("common password", is_common_password("password123") is True)
    check("common variant", is_common_password("Password1!") is True)
    check("uncommon ok", is_common_password("Str0ng!PassWord") is False)
    check("sequential run", is_common_password("abc1234") is True)


def test_report():
    report = password_strength_report("Str0ng!PassWord")
    check("report valid", report["valid"] is True and report["score"] >= 3)
    report = password_strength_report("weak")
    check("report invalid", report["valid"] is False and report["issues"])


def test_history():
    history = PasswordHistory(limit=3)
    h1 = hash_password("OldPass1!")
    h2 = hash_password("OldPass2!")
    h3 = hash_password("OldPass3!")
    history.add(h1); history.add(h2); history.add(h3)
    check("history reuse detected", history.contains("OldPass1!") is True)
    history.add(hash_password("OldPass4!"))
    check("history limit enforced", len(history) == 3)
    check("history new ok", history.contains("NewPass1!") is False)


if __name__ == "__main__":
    test_hash_verify()
    test_policy()
    test_common()
    test_report()
    test_history()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
