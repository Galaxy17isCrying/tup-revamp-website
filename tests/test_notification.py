#!/usr/bin/env python3
"""Tests for backend/notification.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from notification import (  # noqa: E402
    render_admission_confirmation, render_entrance_exam_schedule,
    render_qualification_letter, ConsoleSender,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_confirmation():
    msg = render_admission_confirmation("Juan Dela Cruz", "CU-APP-26-F-abcd1234", "BS Computer Science")
    check("has subject", "Application Received" in msg)
    check("has name", "Juan Dela Cruz" in msg)
    check("has reference", "CU-APP-26-F-abcd1234" in msg)
    check("has program", "BS Computer Science" in msg)


def test_exam_schedule():
    msg = render_entrance_exam_schedule("Maria Clara", "CU-APP-26-G-wxyz", "2026-11-20", "Room 101")
    check("has exam subject", "Entrance Examination Schedule" in msg)
    check("has date", "2026-11-20" in msg)
    check("has venue", "Room 101" in msg)


def test_qualification():
    msg = render_qualification_letter("Juan Dela Cruz", "CU-APP-26-F-abcd1234", "BS Civil Engineering")
    check("has offer subject", "Offer of Admission" in msg)
    check("has program", "BS Civil Engineering" in msg)


def test_console_sender():
    sender = ConsoleSender()
    check("sender returns true", sender.send("hello") is True)


if __name__ == "__main__":
    test_confirmation()
    test_exam_schedule()
    test_qualification()
    test_console_sender()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
