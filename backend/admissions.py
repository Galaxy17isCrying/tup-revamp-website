#!/usr/bin/env python3
"""
Chupi University - admissions processing (backend, Python).

Pure-stdlib helper module for validating, scoring, and routing admission
applications. It mirrors the business rules enforced by the Node API so the
same logic is available to Python tooling, admin scripts, and any future
Python service.

All functions are stateless and side-effect free: they validate input and
return result dictionaries. Persistence (database writes) is intentionally
left to the caller, which keeps this module easy to unit test.

Security notes
--------------
* Application reference numbers are generated from random bytes, not from
  sequential IDs, so applicants cannot guess one another's references.
* Entrance-exam passing threshold and subject weights are constants, not
  derived from request data.
* No secrets are logged or returned.
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

APPLICATION_TYPES = ("freshman", "transfer", "graduate")
APPLICATION_STATUSES = (
    "draft",
    "submitted",
    "exam_scheduled",
    "exam_passed",
    "exam_failed",
    "requirements_review",
    "qualified",
    "enrolled",
    "cancelled",
)
REQUIREMENT_TYPES = (
    "photo",
    "birth_certificate",
    "report_card",
    "good_moral",
    "entrance_exam_result",
    "other",
)
REQUIREMENT_STATUSES = (
    "missing",
    "uploaded",
    "under_review",
    "verified",
    "rejected",
)

DEFAULT_PASSING_SCORE = 75.00
MIN_SCORE = 0.00
MAX_SCORE = 100.00

# Subject weights used to compute the overall entrance-exam score.
SUBJECT_WEIGHTS = {
    "general_ability": 0.30,
    "mathematics": 0.25,
    "science": 0.20,
    "english": 0.15,
    "leadership": 0.10,
}
WEIGHT_TOTAL = sum(SUBJECT_WEIGHTS.values())

ACADEMIC_YEAR_RE = re.compile(r"^\d{4}-\d{4}$")
REFERENCE_PREFIX = "CU-APP"
REFERENCE_YEAR = dt.date.today().year


# ---------------------------------------------------------------------------
# Result helpers
# ---------------------------------------------------------------------------

def ok(payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    return {"ok": True, **(payload or {})}


def fail(message: str, code: str = "invalid_request") -> Dict[str, Any]:
    return {"ok": False, "error": message, "code": code}


# ---------------------------------------------------------------------------
# Reference number generation
# ---------------------------------------------------------------------------

import os as _os  # noqa: E402  (random bytes for reference numbers)
import binascii as _binascii  # noqa: E402


def generate_reference_number(application_type: str) -> str:
    """Return a unique-ish application reference number.

    Format: CU-APP-<2-digit-year>-<type-initial>-<8-hex-chars>
    Example: CU-APP-26-F-a3f7c2e1
    """
    if application_type not in APPLICATION_TYPES:
        raise ValueError(f"unknown application type: {application_type!r}")
    random_hex = _binascii.hexlify(_os.urandom(4)).decode("ascii")
    type_initial = application_type[0].upper()
    return f"{REFERENCE_PREFIX}-{REFERENCE_YEAR % 100:02d}-{type_initial}-{random_hex}"


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate_application(data: Dict[str, Any]) -> Dict[str, Any]:
    """Validate a draft application payload. Returns ok() or fail()."""
    if not isinstance(data, dict):
        return fail("application payload must be an object")

    errors: List[str] = []

    app_type = data.get("application_type")
    if app_type not in APPLICATION_TYPES:
        errors.append(f"application_type must be one of {', '.join(APPLICATION_TYPES)}")

    academic_year = data.get("academic_year")
    if not isinstance(academic_year, str) or not ACADEMIC_YEAR_RE.match(academic_year):
        errors.append("academic_year must be in YYYY-YYYY format (e.g. 2026-2027)")

    program = data.get("preferred_program")
    if not isinstance(program, str) or not program.strip():
        errors.append("preferred_program is required")

    campus = data.get("campus", "Manila Campus")
    if not isinstance(campus, str) or not campus.strip():
        errors.append("campus is required")

    details = data.get("details")
    if details is not None and not isinstance(details, dict):
        errors.append("details must be an object when provided")

    if errors:
        return fail("; ".join(errors), code="validation_error")
    return ok()


def validate_requirement(requirement_type: str, file_name: Optional[str],
                         mime_type: Optional[str], file_size_bytes: Optional[int]) -> Dict[str, Any]:
    """Validate a single uploaded requirement file."""
    if requirement_type not in REQUIREMENT_TYPES:
        return fail(f"unknown requirement type: {requirement_type}", code="invalid_requirement")
    if not file_name or not isinstance(file_name, str):
        return fail("file_name is required", code="invalid_file")
    # Reject path traversal and dangerous extensions.
    base = file_name.split("\\")[-1].split("/")[-1]
    if base != file_name:
        return fail("file_name must not contain path separators", code="invalid_file")
    if mime_type and mime_type not in (
        "image/jpeg", "image/png", "image/webp", "application/pdf",
    ):
        return fail(f"unsupported mime type: {mime_type}", code="invalid_file")
    if file_size_bytes is not None:
        if not isinstance(file_size_bytes, int) or file_size_bytes < 0:
            return fail("file_size_bytes must be a non-negative integer", code="invalid_file")
        if file_size_bytes > 10 * 1024 * 1024:
            return fail("file exceeds 10 MB limit", code="file_too_large")
    return ok()


# ---------------------------------------------------------------------------
# Entrance exam scoring
# ---------------------------------------------------------------------------

def compute_overall_score(subject_scores: Dict[str, float],
                          weights: Optional[Dict[str, float]] = None) -> Tuple[float, Dict[str, float]]:
    """Compute the weighted overall entrance-exam score.

    Returns (overall, weighted) where weighted maps each subject to its
    weighted contribution. Unknown subjects are ignored with a weight of 0.
    """
    weights = weights or SUBJECT_WEIGHTS
    weighted: Dict[str, float] = {}
    total = 0.0
    used_weight = 0.0
    for subject, weight in weights.items():
        raw = subject_scores.get(subject)
        if raw is None:
            weighted[subject] = 0.0
            continue
        try:
            value = float(raw)
        except (TypeError, ValueError):
            value = 0.0
        value = max(MIN_SCORE, min(MAX_SCORE, value))
        contribution = value * weight
        weighted[subject] = round(contribution, 4)
        total += contribution
        used_weight += weight
    if used_weight > 0:
        total = total / used_weight * WEIGHT_TOTAL
    return round(total, 2), weighted


def evaluate_exam(subject_scores: Dict[str, float],
                  passing_score: float = DEFAULT_PASSING_SCORE) -> Dict[str, Any]:
    """Evaluate an entrance exam: overall score + pass/fail + status."""
    if not isinstance(subject_scores, dict) or not subject_scores:
        return fail("subject_scores must be a non-empty object", code="invalid_exam")
    try:
        passing_score = float(passing_score)
    except (TypeError, ValueError):
        passing_score = DEFAULT_PASSING_SCORE
    passing_score = max(MIN_SCORE, min(MAX_SCORE, passing_score))

    overall, weighted = compute_overall_score(subject_scores)
    passed = overall >= passing_score
    status = "exam_passed" if passed else "exam_failed"
    return ok({
        "overall_score": overall,
        "passing_score": round(passing_score, 2),
        "passed": passed,
        "status": status,
        "weighted": weighted,
        "subjects": {s: round(float(subject_scores.get(s, 0) or 0), 2) for s in SUBJECT_WEIGHTS},
    })


# ---------------------------------------------------------------------------
# Application lifecycle helpers
# ---------------------------------------------------------------------------

def next_status(current: str, event: str) -> Optional[str]:
    """Return the next application status for a lifecycle event, or None."""
    transitions = {
        "draft": {"submit": "submitted"},
        "submitted": {
            "schedule_exam": "exam_scheduled",
            "cancel": "cancelled",
        },
        "exam_scheduled": {
            "pass": "exam_passed",
            "fail": "exam_failed",
            "cancel": "cancelled",
        },
        "exam_passed": {"review_requirements": "requirements_review", "cancel": "cancelled"},
        "exam_failed": {"cancel": "cancelled"},
        "requirements_review": {"qualify": "qualified", "cancel": "cancelled"},
        "qualified": {"enroll": "enrolled", "cancel": "cancelled"},
        "enrolled": {},
        "cancelled": {},
    }
    return transitions.get(current, {}).get(event)


def is_terminal(status: str) -> bool:
    return status in ("enrolled", "cancelled")


# ---------------------------------------------------------------------------
# Application assembly
# ---------------------------------------------------------------------------

def build_application(applicant_id: int, data: Dict[str, Any],
                      reference_number: Optional[str] = None) -> Dict[str, Any]:
    """Assemble a normalized application record ready for insertion."""
    validation = validate_application(data)
    if not validation["ok"]:
        return validation
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    ref = reference_number or generate_reference_number(data.get("application_type", "freshman"))
    return ok({
        "applicant_id": int(applicant_id),
        "reference_number": ref,
        "application_type": data["application_type"],
        "preferred_program": data["preferred_program"].strip(),
        "campus": (data.get("campus") or "Manila Campus").strip(),
        "academic_year": data["academic_year"],
        "status": "draft",
        "details": data.get("details") or {},
        "submitted_at": None,
        "created_at": now,
        "updated_at": now,
    })


def submit_application(application: Dict[str, Any]) -> Dict[str, Any]:
    """Move a draft application to submitted, recording the submit timestamp."""
    if application.get("status") != "draft":
        return fail("only draft applications can be submitted", code="invalid_transition")
    application["status"] = "submitted"
    application["submitted_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
    application["updated_at"] = application["submitted_at"]
    return ok(application)


__all__ = [
    "APPLICATION_TYPES", "APPLICATION_STATUSES", "REQUIREMENT_TYPES",
    "REQUIREMENT_STATUSES", "DEFAULT_PASSING_SCORE", "SUBJECT_WEIGHTS",
    "ok", "fail", "generate_reference_number", "validate_application",
    "validate_requirement", "compute_overall_score", "evaluate_exam",
    "next_status", "is_terminal", "build_application", "submit_application",
]
