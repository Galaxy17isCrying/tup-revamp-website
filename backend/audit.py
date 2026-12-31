#!/usr/bin/env python3
"""
Chupi University - audit logging (backend, Python).

Helpers for writing structured audit-log records (actor, action, detail) and
validating them before they are persisted. Mirrors the database
``audit_log`` table schema (actor, action, detail, created_at).

Stdlib only. These functions build audit records; persistence is left to
the caller so the module stays easy to test.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

MAX_ACTOR_LEN = 120
MAX_ACTION_LEN = 48
MAX_DETAIL_LEN = 255

AUDIT_ACTIONS = (
    "student_login", "student_logout", "student_profile_updated",
    "staff_login", "staff_logout", "staff_mfa_enabled", "staff_mfa_disabled",
    "student_created", "student_updated", "student_deleted",
    "subject_added", "subject_updated", "section_opened",
    "teacher_assigned", "section_changed", "section_deleted",
    "enrollment_added", "enrollment_dropped", "grade_sheet_submitted",
    "grade_sheet_approved", "grade_sheet_returned", "grade_sheet_finalized",
    "document_requested", "document_released", "graduation_applied",
    "graduation_approved", "graduation_rejected", "application_submitted",
    "application_qualified", "account_disabled", "account_enabled",
    "password_reset", "signed_out_everywhere", "anonymous",
)


def validate_actor(actor: str) -> str:
    if not actor or not isinstance(actor, str):
        raise ValueError("actor is required")
    actor = actor.strip()
    if len(actor) > MAX_ACTOR_LEN:
        raise ValueError(f"actor exceeds {MAX_ACTOR_LEN} characters")
    return actor


def validate_action(action: str) -> str:
    if not action or not isinstance(action, str):
        raise ValueError("action is required")
    action = action.strip().lower().replace(" ", "_")
    if len(action) > MAX_ACTION_LEN:
        raise ValueError(f"action exceeds {MAX_ACTION_LEN} characters")
    return action


def validate_detail(detail: str) -> str:
    if detail is None:
        return ""
    detail = str(detail)
    if len(detail) > MAX_DETAIL_LEN:
        detail = detail[:MAX_DETAIL_LEN]
    return detail


def make_record(actor: str, action: str, detail: str = "") -> Dict[str, Any]:
    """Build a validated audit-log record."""
    return {
        "actor": validate_actor(actor),
        "action": validate_action(action),
        "detail": validate_detail(detail),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


def make_sql_params(record: Dict[str, Any]) -> tuple:
    """Return the record as a parameter tuple for an INSERT into audit_log."""
    return (record["actor"], record["action"], record["detail"])


def is_auditable_action(action: str) -> bool:
    return action in AUDIT_ACTIONS


def summarize(records: List[Dict[str, Any]]) -> Dict[str, int]:
    """Count records by action."""
    counts: Dict[str, int] = {}
    for record in records:
        action = record.get("action", "unknown")
        counts[action] = counts.get(action, 0) + 1
    return counts


__all__ = [
    "MAX_ACTOR_LEN", "MAX_ACTION_LEN", "MAX_DETAIL_LEN",
    "validate_actor", "validate_action", "validate_detail",
    "make_record", "make_sql_params", "is_auditable_action", "summarize",
]
