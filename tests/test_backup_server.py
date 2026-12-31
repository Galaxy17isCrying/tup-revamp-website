#!/usr/bin/env python3
"""Tests for backend/backup_server.py (content + rendering helpers)."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
import backup_server  # noqa: E402

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_content_payload():
    payload = backup_server.content_payload()
    check("backup flag", payload.get("backup") is True)
    check("server id", payload.get("server") == "python-fallback")
    check("colleges", len(payload.get("colleges", [])) == 6)
    check("announcements", len(payload.get("announcements", [])) == 4)
    check("advisory", len(payload.get("advisory", [])) == 3)
    check("term present", "sy" in payload.get("term", {}))
    check("nav present", isinstance(payload.get("nav"), list))


def test_college_lookup():
    coe = backup_server.college_by_code("COE")
    check("COE found", coe is not None and coe.get("name") == "Ironspire College of Engineering")
    check("bogus none", backup_server.college_by_code("ZZZ") is None)
    check("all codes", [c.get("code") for c in backup_server.colleges()]
          == ["COE", "COS", "CIT", "CIE", "CAFA", "CLA"])


def test_rendering():
    home = backup_server.render_home()
    check("home has colleges", "Ironspire" in home)
    check("home has backup tag", "python-fallback" in home or "Python backup" in home)
    colleges_page = backup_server.render_colleges()
    check("colleges page has COE", "Ironspire College of Engineering" in colleges_page)
    coe_page = backup_server.render_college("COE")
    check("COE page mission", "safe and lasting infrastructure" in coe_page)
    not_found = backup_server.render_not_found()
    check("not found title", "Page not found" in not_found)


def test_health_content_json():
    import json
    health = json.loads(backup_server.render_health())
    check("health ok", health.get("status") == "ok")
    check("health colleges_loaded", health.get("colleges_loaded") == 6)
    content = json.loads(backup_server.render_content())
    check("content is backup", content.get("backup") is True)


if __name__ == "__main__":
    test_content_payload()
    test_college_lookup()
    test_rendering()
    test_health_content_json()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
