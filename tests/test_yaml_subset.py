#!/usr/bin/env python3
"""Tests for scripts/yaml_subset.py (stdlib YAML subset parser)."""

import sys
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from yaml_subset import parse_file, parse_yaml  # noqa: E402

DATA_DIR = os.path.join(ROOT, "data")

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_colleges():
    data = parse_file(os.path.join(DATA_DIR, "colleges.yml"))
    check("colleges is list", isinstance(data, list))
    check("six colleges", len(data) == 6)
    codes = [c.get("code") for c in data]
    check("college codes", codes == ["COE", "COS", "CIT", "CIE", "CAFA", "CLA"])
    coe = data[0]
    check("COE name", coe.get("name") == "Ironspire College of Engineering")
    check("COE programs", len(coe.get("programs") or []) == 8)
    check("COE officials", len(coe.get("officials") or []) == 4)
    check("COE history", len(coe.get("history") or []) == 8)
    check("COE color", coe.get("color") == "#8c1c13")


def test_term():
    data = parse_file(os.path.join(DATA_DIR, "term.yml"))
    check("term dict", isinstance(data, dict))
    check("sy", data.get("sy") == "2026-2027")
    check("term int", data.get("term") == 1)


def test_nav():
    data = parse_file(os.path.join(DATA_DIR, "nav.yml"))
    check("nav is list", isinstance(data, list))
    check("nav has Home", data[0].get("label") == "Home")
    about = next((i for i in data if i.get("label") == "About"), None)
    check("About has children", about is not None and "children" in about)
    if about:
        check("About first child label", about["children"][0].get("label") == "University profile")


def test_announcements():
    data = parse_file(os.path.join(DATA_DIR, "announcements.yml"))
    check("announcements is list", isinstance(data, list))
    check("four announcements", len(data) == 4)
    check("first has tag", data[0].get("tag") == "Advisory")


def test_flow_mapping():
    text = "- { label: Home, url: \"/\" }\n- { label: About, url: \"#\" }\n"
    data = parse_yaml(text)
    check("flow sequence parsed", isinstance(data, list) and len(data) == 2)
    check("flow mapping values", data[0] == {"label": "Home", "url": "/"})


def test_scalars():
    text = "flag: true\ncount: 42\npi: 3.14\nname: 'Chupi'\nempty:\n"
    data = parse_yaml(text)
    check("bool true", data.get("flag") is True)
    check("int", data.get("count") == 42)
    check("float", data.get("pi") == 3.14)
    check("quoted string", data.get("name") == "Chupi")
    check("empty -> None", data.get("empty") is None)


if __name__ == "__main__":
    test_colleges()
    test_term()
    test_nav()
    test_announcements()
    test_flow_mapping()
    test_scalars()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
