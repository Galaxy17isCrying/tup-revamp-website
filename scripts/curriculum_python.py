#!/usr/bin/env python3
"""
Chupi University - curriculum processing (backend, Python).

Loads college/program curriculum data from data/*.yml and produces summary
reports and validation. Mirrors the curriculum concerns of the Node
scripts/curriculum.mjs.

Stdlib only.
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any, Dict, List

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from yaml_subset import parse_file as _parse_file  # noqa: E402


def load_colleges() -> List[Dict[str, Any]]:
    return _parse_file(os.path.join(DATA_DIR, "colleges.yml")) or []


def curriculum_summary() -> Dict[str, Any]:
    colleges = load_colleges()
    total_programs = 0
    by_college: Dict[str, int] = {}
    for college in colleges:
        code = college.get("code")
        programs = college.get("programs") or []
        total_programs += len(programs)
        by_college[code] = len(programs)
    return {
        "colleges": len(colleges),
        "total_programs": total_programs,
        "by_college": dict(sorted(by_college.items())),
    }


def find_program(college_code: str, program_name: str) -> Dict[str, Any]:
    for college in load_colleges():
        if college.get("code") != college_code:
            continue
        for program in college.get("programs") or []:
            if program.lower() == program_name.lower():
                return {"college": college, "program": program}
    return {}


def main(argv=None) -> int:
    import argparse
    parser = argparse.ArgumentParser(description="Curriculum summary from data/*.yml.")
    parser.add_argument("--json", action="store_true", help="Emit JSON summary")
    args = parser.parse_args(argv)
    summary = curriculum_summary()
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(f"Colleges: {summary['colleges']}")
        print(f"Total programs: {summary['total_programs']}")
        print("By college:")
        for code, count in summary["by_college"].items():
            print(f"  {code}: {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
