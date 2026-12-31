#!/usr/bin/env python3
"""Run all Chupi University Python test modules."""

import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TEST_FILES = [
    "test_passwd.py",
    "test_yaml_subset.py",
    "test_admissions.py",
    "test_records.py",
    "test_analytics.py",
    "test_backup_server.py",
    "test_content_service.py",
    "test_rate_limiter.py",
    "test_export.py",
    "test_audit.py",
    "test_notification.py",
    "test_registrar.py",
    "test_reports.py",
    "test_cors.py",
    "test_config.py",
    "test_session.py",
    "test_portal.py",
    "test_registry.py",
]


def main():
    results = {}
    for name in TEST_FILES:
        path = os.path.join(HERE, name)
        print(f"=" * 60)
        print(f"Running {name}")
        print("=" * 60)
        try:
            runpy.run_path(path, run_name="__main__")
            results[name] = "PASS"
        except SystemExit as exc:
            results[name] = "PASS" if exc.code in (0, None) else "FAIL"
        except Exception as exc:  # noqa: BLE001
            print(f"ERROR running {name}: {exc}")
            results[name] = "ERROR"
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    all_pass = True
    for name, status in results.items():
        print(f"  {name:30s} {status}")
        if status != "PASS":
            all_pass = False
    sys.exit(0 if all_pass else 1)


if __name__ == "__main__":
    main()
