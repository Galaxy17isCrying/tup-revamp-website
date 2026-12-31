#!/usr/bin/env python3
"""
Chupi University - registrar workflow (backend, Python).

Helpers for registrar document requests and graduation applications: status
transitions, validation, and record assembly. Mirrors the business rules
enforced by the Node staff dashboards (backend/staff-registrar.mjs).

Pure standard library, stateless, side-effect free.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Document requests
# ---------------------------------------------------------------------------

DOCUMENT_TYPES = (
    "certificate_of_enrollment",
    "certificate_of_grades",
    "transcript_of_records",
    "good_moral",
    "diploma_copy",
)

DOCUMENT_STATUSES = ("pending", "processing", "ready", "released", "rejected")

DOCUMENT_TRANSITIONS = {
    "pending": {"process": "processing", "reject": "rejected"},
    "processing": {"ready": "ready", "reject": "rejected"},
    "ready": {"release": "released"},
    "released": {},
    "rejected": {},
}

DOCUMENT_TYPE_LABELS = {
    "certificate_of_enrollment": "Certificate of Enrollment",
    "certificate_of_grades": "Certificate of Grades",
    "transcript_of_records": "Transcript of Records",
    "good_moral": "Good Moral Character",
    "diploma_copy": "Diploma Copy",
}


def validate_document_request(data: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(data, dict):
        return {"ok": False, "error": "request must be an object", "code": "invalid_request"}
    errors: List[str] = []
    doc_type = data.get("doc_type")
    if doc_type not in DOCUMENT_TYPES:
        errors.append(f"doc_type must be one of {', '.join(DOCUMENT_TYPES)}")
    purpose = data.get("purpose")
    if not isinstance(purpose, str) or not purpose.strip():
        errors.append("purpose is required")
    copies = data.get("copies", 1)
    try:
        copies = int(copies)
    except (TypeError, ValueError):
        return {"ok": False, "error": "copies must be an integer", "code": "invalid_request"}
    if copies < 1 or copies > 10:
        errors.append("copies must be between 1 and 10")
    if errors:
        return {"ok": False, "error": "; ".join(errors), "code": "validation_error"}
    return {"ok": True, "doc_type": doc_type, "purpose": purpose.strip(), "copies": copies}


def next_document_status(current: str, action: str) -> Optional[str]:
    return DOCUMENT_TRANSITIONS.get(current, {}).get(action)


def is_document_final(status: str) -> bool:
    return status in ("released", "rejected")


def document_type_label(doc_type: str) -> str:
    return DOCUMENT_TYPE_LABELS.get(doc_type, doc_type)


# ---------------------------------------------------------------------------
# Graduation applications
# ---------------------------------------------------------------------------

GRADUATION_STATUSES = ("submitted", "endorsed", "approved", "rejected")

GRADUATION_TRANSITIONS = {
    "submitted": {"endorse": "endorsed", "reject": "rejected"},
    "endorsed": {"approve": "approved", "reject": "rejected"},
    "approved": {},
    "rejected": {},
}


def validate_graduation_application(data: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(data, dict):
        return {"ok": False, "error": "application must be an object", "code": "invalid_request"}
    errors: List[str] = []
    sy = data.get("sy")
    if not isinstance(sy, str) or len(sy) != 9:
        errors.append("sy must be in YYYY-YYYY format")
    if errors:
        return {"ok": False, "error": "; ".join(errors), "code": "validation_error"}
    return {"ok": True, "sy": sy}


def next_graduation_status(current: str, action: str, role: str) -> Optional[str]:
    transition = GRADUATION_TRANSITIONS.get(current, {}).get(action)
    if transition is None:
        return None
    # Role gating: dean endorses, registrar approves.
    if action == "endorse" and role != "dean":
        return None
    if action == "approve" and role != "registrar":
        return None
    return transition


# ---------------------------------------------------------------------------
# Record assembly
# ---------------------------------------------------------------------------

def build_document_request(student_id: int, data: Dict[str, Any]) -> Dict[str, Any]:
    validation = validate_document_request(data)
    if not validation["ok"]:
        return validation
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()
    return {
        "ok": True,
        "student_id": int(student_id),
        "doc_type": validation["doc_type"],
        "copies": validation["copies"],
        "purpose": validation["purpose"],
        "status": "pending",
        "created_at": now,
        "updated_at": now,
    }


__all__ = [
    "DOCUMENT_TYPES", "DOCUMENT_STATUSES", "GRADUATION_STATUSES",
    "validate_document_request", "next_document_status", "is_document_final",
    "document_type_label", "validate_graduation_application",
    "next_graduation_status", "build_document_request",
]
