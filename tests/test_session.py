#!/usr/bin/env python3
"""Tests for backend/session.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from session import (  # noqa: E402
    new_token, hash_token, set_cookie_header, clear_cookie_header,
    parse_cookie, constant_time_compare, now_ts, is_expired,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_token_hash():
    t1 = new_token()
    t2 = new_token()
    check("token unique", t1 != t2)
    check("hash deterministic", hash_token(t1) == hash_token(t1))
    check("hash differs", hash_token(t1) != hash_token(t2))
    check("constant time equal", constant_time_compare("abc", "abc") is True)
    check("constant time not equal", constant_time_compare("abc", "abd") is False)


def test_cookie_header():
    header = set_cookie_header("session", "tok123", secure=False)
    check("set cookie", "session=tok123" in header and "HttpOnly" in header and "SameSite=Strict" in header)
    header_secure = set_cookie_header("session", "tok123", secure=True)
    check("secure flag", "Secure" in header_secure)
    cleared = clear_cookie_header("session")
    check("clear cookie", "Max-Age=0" in cleared and "session=" in cleared)


def test_parse_cookie():
    check("parse", parse_cookie("a=1; session=tok; b=2", "session") == "tok")
    check("parse missing", parse_cookie("a=1; b=2", "session") is None)
    check("parse empty", parse_cookie("", "session") is None)


def test_time():
    check("now positive", now_ts() > 1_700_000_000)
    check("not expired", is_expired(now_ts() + 1000) is False)
    check("expired", is_expired(now_ts() - 1000) is True)


if __name__ == "__main__":
    test_token_hash()
    test_cookie_header()
    test_parse_cookie()
    test_time()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
