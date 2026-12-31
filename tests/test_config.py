#!/usr/bin/env python3
"""Tests for backend/config.py."""

import sys
import os
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from config import load_env, AppConfig, load_config, bool_flag, int_flag  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_load_env():
    with tempfile.NamedTemporaryFile("w", suffix=".env", delete=False) as handle:
        handle.write("PORT=4590\nDB_NAME=testdb\n# comment\nEMPTY=\n")
        path = handle.name
    try:
        values = load_env(path)
        check("port parsed", values.get("PORT") == "4590")
        check("db name", values.get("DB_NAME") == "testdb")
        check("empty value", values.get("EMPTY") == "")
    finally:
        os.remove(path)


def test_bool_flag():
    check("true", bool_flag("PORT", {"PORT": "true"}, False) is True)
    check("false", bool_flag("PORT", {"PORT": "false"}, True) is False)
    check("default", bool_flag("MISSING", {}, True) is True)


def test_int_flag():
    check("int", int_flag("PORT", {"PORT": "4590"}, 0) == 4590)
    check("default missing", int_flag("MISSING", {}, 7) == 7)
    check("bad int default", int_flag("PORT", {"PORT": "notanumber"}, 7) == 7)


def test_app_config():
    cfg = AppConfig({"PORT": "4590", "DB_NAME": "chupi_uni", "HOST": "localhost"})
    check("port", cfg.port == 4590)
    check("db name", cfg.db_name == "chupi_uni")
    check("host", cfg.host == "localhost")
    check("validate empty", cfg.validate() == [])


def test_app_config_bad_port():
    cfg = AppConfig({"PORT": "99999", "DB_NAME": "x"})
    problems = cfg.validate()
    check("bad port flagged", any("PORT" in p for p in problems))


if __name__ == "__main__":
    test_load_env()
    test_bool_flag()
    test_int_flag()
    test_app_config()
    test_app_config_bad_port()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
