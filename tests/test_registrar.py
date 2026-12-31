#!/usr/bin/env python3
"""Tests for backend/registrar.py."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from registrar import (  # noqa: E402
    validate_document_request, next_document_status, is_document_final,
    document_type_label, validate_graduation_application,
    next_graduation_status, build_document_request,
)

failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"PASS  {name}")
    else:
        print(f"FAIL  {name} {detail}")
        failures.append(name)


def test_document_request():
    check("valid", validate_document_request({
        "doc_type": "transcript_of_records", "purpose": "employment",
        "copies": 2,
    })["ok"] is True)
    check("bad type", validate_document_request({
        "doc_type": "passport", "purpose": "x", "copies": 1,
    })["ok"] is False)
    check("copies too many", validate_document_request({
        "doc_type": "good_moral", "purpose": "x", "copies": 20,
    })["ok"] is False)
    check("missing purpose", validate_document_request({
        "doc_type": "good_moral", "copies": 1,
    })["ok"] is False)


def test_document_status():
    check("pending->processing", next_document_status("pending", "process") == "processing")
    check("processing->ready", next_document_status("processing", "ready") == "ready")
    check("ready->released", next_document_status("ready", "release") == "released")
    check("released final", next_document_status("released", "release") is None)
    check("is_final released", is_document_final("released") is True)
    check("is_final pending", is_document_final("pending") is False)
    check("label", document_type_label("transcript_of_records") == "Transcript of Records")


def test_graduation():
    check("submitted->endorsed dean", next_graduation_status("submitted", "endorse", "dean") == "endorsed")
    check("endorsed->approved registrar", next_graduation_status("endorsed", "approve", "registrar") == "approved")
    check("dean cannot approve", next_graduation_status("endorsed", "approve", "dean") is None)
    check("registrar cannot endorse", next_graduation_status("submitted", "endorse", "registrar") is None)
    check("bad sy", validate_graduation_application({"sy": "2026"})["ok"] is False)
    check("good sy", validate_graduation_application({"sy": "2026-2027"})["ok"] is True)


def test_build_request():
    req = build_document_request(5, {
        "doc_type": "certificate_of_grades", "purpose": "scholarship", "copies": 1,
    })
    check("build ok", req.get("ok") is True)
    check("student id", req.get("student_id") == 5)
    check("status pending", req.get("status") == "pending")


if __name__ == "__main__":
    test_document_request()
    test_document_status()
    test_graduation()
    test_build_request()
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)
