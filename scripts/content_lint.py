#!/usr/bin/env python3
"""
Chupi University - content linter for data/*.yml.

Validates the YAML content files that feed both the Node API (/api/content)
and the Python backup server. Runs without PyYAML using the stdlib subset
parser used by scripts/render_backup_pages.py and backend/backup_server.py.

Checks
------
* colleges.yml: every college has code, name, tagline, dean, color, style,
  programs, mission, vision, values, officials; codes are unique and match
  ^[A-Z]{2,6}$; officials have role/name/dept.
* term.yml: sy and term present.
* announcements.yml: each item has tag, date, iso, title; iso is a valid date.
* nav.yml: every item has a label; child items have label/url.

Usage
-----
    python scripts/content_lint.py
    python scripts/content_lint.py --strict   # warnings become failures

Exit 0 = clean, 1 = problems found.
"""

import argparse
import datetime as dt
import os
import re
import sys

# Shared stdlib YAML subset parser (same one used by the backup server).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from yaml_subset import parse_file as _parse_file  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")

findings = []  # (severity, file, message)


def load_yaml(name):
    """Load a data file by name (e.g. 'colleges.yml')."""
    path = os.path.join(DATA_DIR, name)
    if not os.path.isfile(path):
        return None
    return _parse_file(path)


def add(severity, file, message):
    findings.append((severity, file, message))


# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------

CODE_RE = re.compile(r"^[A-Z]{2,6}$")
REQUIRED_COLLEGE = ["code", "name", "tagline", "dean", "color", "style",
                    "programs", "mission", "vision", "values", "officials"]
REQUIRED_OFFICIAL = ["role", "name", "dept"]
REQUIRED_ANNOUNCEMENT = ["tag", "date", "iso", "title", "url"]
REQUIRED_NAV_ITEM = ["label"]


def lint_colleges(data):
    if not isinstance(data, list):
        add("fail", "colleges.yml", "top level must be a list of colleges")
        return
    codes = set()
    for idx, college in enumerate(data):
        label = f"colleges.yml[{idx}]"
        if not isinstance(college, dict):
            add("fail", label, "college entry is not a mapping")
            continue
        code = college.get("code")
        if not code or not CODE_RE.match(str(code)):
            add("fail", label, f"invalid college code {code!r} (expected 2-6 uppercase letters)")
        else:
            if code in codes:
                add("fail", label, f"duplicate college code {code}")
            codes.add(code)
        for field in REQUIRED_COLLEGE:
            if field not in college or college[field] in (None, ""):
                add("warn", label, f"missing or empty field '{field}'")
        for field in ("programs", "goals", "values", "history", "officials"):
            if field in college and not isinstance(college[field], list):
                add("warn", label, f"'{field}' should be a list")
        for oidx, official in enumerate(college.get("officials") or []):
            olabel = f"{label}.officials[{oidx}]"
            if not isinstance(official, dict):
                add("fail", olabel, "official is not a mapping")
                continue
            for field in REQUIRED_OFFICIAL:
                if field not in official or not official[field]:
                    add("warn", olabel, f"missing or empty '{field}'")


def lint_term(data):
    if not isinstance(data, dict):
        add("fail", "term.yml", "top level must be a mapping")
        return
    if not data.get("sy"):
        add("warn", "term.yml", "missing 'sy' (school year)")
    if not data.get("term"):
        add("warn", "term.yml", "missing 'term'")


def lint_announcements(data):
    if not isinstance(data, list):
        add("fail", "announcements.yml", "top level must be a list")
        return
    for idx, item in enumerate(data):
        label = f"announcements.yml[{idx}]"
        if not isinstance(item, dict):
            add("fail", label, "announcement entry is not a mapping")
            continue
        for field in REQUIRED_ANNOUNCEMENT:
            if field not in item or not item[field]:
                add("warn", label, f"missing or empty '{field}'")
        iso = item.get("iso")
        if iso:
            try:
                dt.date.fromisoformat(str(iso))
            except ValueError:
                add("fail", label, f"invalid iso date {iso!r}")


def lint_nav(data):
    if not isinstance(data, list):
        add("fail", "nav.yml", "top level must be a list")
        return
    for idx, item in enumerate(data):
        label = f"nav.yml[{idx}]"
        if not isinstance(item, dict):
            add("fail", label, "nav entry is not a mapping")
            continue
        if not item.get("label"):
            add("fail", label, "missing 'label'")
        for child in (item.get("children") or []):
            if not isinstance(child, dict):
                add("fail", f"{label}.children", "child is not a mapping")
                continue
            if not child.get("label"):
                add("warn", f"{label}.children", "child missing 'label'")
            if not child.get("url"):
                add("warn", f"{label}.children", "child missing 'url'")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Lint the Chupi University data/*.yml content files.")
    parser.add_argument("--strict", action="store_true",
                        help="treat warnings as failures (non-zero exit)")
    args = parser.parse_args(argv)

    checks = [
        ("colleges.yml", lint_colleges),
        ("term.yml", lint_term),
        ("announcements.yml", lint_announcements),
        ("nav.yml", lint_nav),
    ]

    for name, func in checks:
        data = load_yaml(name)
        func(data)

    fails = [f for f in findings if f[0] == "fail"]
    warns = [f for f in findings if f[0] == "warn"]

    print("=" * 68)
    print("Chupi University - content lint (data/*.yml)")
    print("=" * 68)
    print(f"Files checked: {len(checks)}")
    print(f"Findings: {len(fails)} failure(s), {len(warns)} warning(s)")
    print("-" * 68)

    if fails:
        print("FAILURES")
        for _, file, message in fails:
            print(f"  [FAIL] {file}: {message}")
        print()
    if warns:
        print("WARNINGS")
        for _, file, message in warns:
            print(f"  [WARN] {file}: {message}")
        print()

    if not findings:
        print("All content files look good.")
    print("-" * 68)

    if fails:
        sys.exit(1)
    if args.strict and warns:
        sys.exit(1)
    sys.exit(0)


if __name__ == "__main__":
    main(sys.argv[1:])
