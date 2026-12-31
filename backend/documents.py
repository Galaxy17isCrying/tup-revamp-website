#!/usr/bin/env python3
"""
Chupi University - document & certificate generation (backend, Python).

Generates plain-text/HTML renderings of registrar documents (certificate of
enrollment, certificate of grades, transcript of records, good moral,
diploma copy). These are deterministic, side-effect free renderers: given a
student record and document data, they return a rendered document string.

Intended for use by the Node API and admin scripts to produce document
previews/PDF sources without depending on a third-party PDF library.
"""

from __future__ import annotations

from typing import Any, Dict, List

UNIVERSITY_NAME = "Chupi University - Manila"
UNIVERSITY_TAGLINE = "Recognized excellence in engineering and technology education."
REGISTRAR_OFFICE = "Office of the University Registrar"


def _esc(value: Any) -> str:
    from html import escape as _escape
    if value is None:
        return ""
    return _escape(str(value), quote=True)


def _header(title: str, date_issued: str) -> str:
    return (
        f"<div class=\"doc-header\">\n"
        f"  <div class=\"institution\">{_esc(UNIVERSITY_NAME)}</div>\n"
        f"  <div class=\"tagline\">{_esc(UNIVERSITY_TAGLINE)}</div>\n"
        f"  <div class=\"office\">{_esc(REGISTRAR_OFFICE)}</div>\n"
        f"  <div class=\"doc-title\">{_esc(title)}</div>\n"
        f"  <div class=\"date-issued\">Date issued: {_esc(date_issued)}</div>\n"
        f"</div>\n"
    )


def _footer(page: int) -> str:
    return (
        f"<div class=\"doc-footer\">\n"
        f"  {_esc(UNIVERSITY_NAME)} &bull; {_esc(REGISTRAR_OFFICE)} &bull;\n"
        f"  Page {page} &bull; This document is valid when signed by the University Registrar.\n"
        f"</div>\n"
    )


def _student_block(student: Dict[str, Any]) -> str:
    return (
        f"<div class=\"student-block\">\n"
        f"  <div><strong>Student:</strong> {_esc(student.get('name',''))}</div>\n"
        f"  <div><strong>Student ID:</strong> {_esc(student.get('student_id',''))}</div>\n"
        f"  <div><strong>Program:</strong> {_esc(student.get('program',''))}</div>\n"
        f"  <div><strong>Year Level:</strong> {_esc(student.get('year_level',''))}</div>\n"
        f"  <div><strong>College:</strong> {_esc(student.get('college_code',''))}</div>\n"
        f"</div>\n"
    )


# ---------------------------------------------------------------------------
# Document renderers
# ---------------------------------------------------------------------------

def certificate_of_enrollment(student: Dict[str, Any],
                              enrollment: Dict[str, Any],
                              date_issued: str) -> str:
    """Render a Certificate of Enrollment as HTML."""
    parts: List[str] = []
    parts.append(_header("Certificate of Enrollment", date_issued))
    parts.append(_student_block(student))
    parts.append(
        "<div class=\"doc-body\">\n"
        f"  <p>This is to certify that {_esc(student.get('name',''))}, "
        f"Student No. {_esc(student.get('student_id',''))}, is bonafide student "
        f"of {_esc(UNIVERSITY_NAME)} enrolled in the {_esc(student.get('program',''))} "
        f"program for the {_esc(enrollment.get('school_year',''))} school year, "
        f"Term {_esc(enrollment.get('term',''))}.</p>\n"
        f"  <p>This certification is issued upon the request of the student for "
        f"{_esc(enrollment.get('purpose','general purposes'))}.</p>\n"
        "</div>\n"
    )
    parts.append(_footer(1))
    return "\n".join(parts)


def certificate_of_grades(student: Dict[str, Any],
                          grades: List[Dict[str, Any]],
                          date_issued: str) -> str:
    """Render a Certificate of Grades as HTML."""
    parts: List[str] = []
    parts.append(_header("Certificate of Grades", date_issued))
    parts.append(_student_block(student))
    parts.append("<div class=\"doc-body\">\n  <table>\n")
    parts.append(
        "    <thead>\n"
        "      <tr><th>Subject Code</th><th>Subject Title</th><th>Units</th>"
        "<th>Grade</th><th>School Year</th><th>Term</th></tr>\n"
        "    </thead>\n    <tbody>\n"
    )
    for g in grades:
        parts.append(
            f"      <tr><td>{_esc(g.get('subject_code',''))}</td>"
            f"<td>{_esc(g.get('subject_title',''))}</td>"
            f"<td>{_esc(g.get('units',''))}</td>"
            f"<td>{_esc(g.get('grade',''))}</td>"
            f"<td>{_esc(g.get('school_year',''))}</td>"
            f"<td>{_esc(g.get('term',''))}</td></tr>\n"
        )
    parts.append("    </tbody>\n  </table>\n</div>\n")
    parts.append(_footer(1))
    return "\n".join(parts)


def transcript_of_records(student: Dict[str, Any],
                          records: List[Dict[str, Any]],
                          gpa_summary: Dict[str, Any],
                          date_issued: str) -> str:
    """Render a Transcript of Records as HTML."""
    parts: List[str] = []
    parts.append(_header("Transcript of Records", date_issued))
    parts.append(_student_block(student))
    parts.append("<div class=\"doc-body\">\n  <table>\n")
    parts.append(
        "    <thead>\n"
        "      <tr><th>School Year</th><th>Term</th><th>Subject Code</th>"
        "<th>Subject Title</th><th>Units</th><th>Grade</th></tr>\n"
        "    </thead>\n    <tbody>\n"
    )
    current_sy: Any = None
    for r in records:
        if r.get("school_year") != current_sy:
            current_sy = r.get("school_year")
            parts.append(
                f"      <tr><td colspan=\"6\"><strong>{_esc(str(current_sy))}</strong></td></tr>\n"
            )
        parts.append(
            f"      <tr><td>{_esc(r.get('school_year',''))}</td>"
            f"<td>{_esc(r.get('term',''))}</td>"
            f"<td>{_esc(r.get('subject_code',''))}</td>"
            f"<td>{_esc(r.get('subject_title',''))}</td>"
            f"<td>{_esc(r.get('units',''))}</td>"
            f"<td>{_esc(r.get('grade',''))}</td></tr>\n"
        )
    parts.append("    </tbody>\n  </table>\n")
    parts.append(
        f"  <p><strong>Cumulative GPA:</strong> {_esc(gpa_summary.get('gpa','n/a'))}</p>\n"
        f"  <p><strong>Total Units:</strong> {_esc(gpa_summary.get('total_units','0'))}</p>\n"
        f"  <p><strong>Completed:</strong> {_esc(gpa_summary.get('completed','0'))} subjects</p>\n"
        "</div>\n"
    )
    parts.append(_footer(1))
    return "\n".join(parts)


def good_moral(student: Dict[str, Any],
               purpose: str,
               date_issued: str) -> str:
    """Render a Good Moral Certificate as HTML."""
    parts: List[str] = []
    parts.append(_header("Certificate of Good Moral Character", date_issued))
    parts.append(_student_block(student))
    parts.append(
        "<div class=\"doc-body\">\n"
        f"  <p>To whom it may concern:</p>\n"
        f"  <p>This certifies that {_esc(student.get('name',''))}, "
        f"Student No. {_esc(student.get('student_id',''))}, is a student of "
        f"{_esc(UNIVERSITY_NAME)} enrolled in {_esc(student.get('program',''))}. "
        f"During the period of enrollment, the student's conduct has been "
        f"satisfactory and no derogatory record has been filed against the "
        f"student in the Office of Student Affairs.</p>\n"
        f"  <p>This certification is issued for {_esc(purpose)}.</p>\n"
        "</div>\n"
    )
    parts.append(_footer(1))
    return "\n".join(parts)


def diploma_copy(student: Dict[str, Any],
                 program: str,
                 school_year: str,
                 date_issued: str) -> str:
    """Render a Diploma Copy as HTML."""
    parts: List[str] = []
    parts.append(_header("Diploma Copy", date_issued))
    parts.append(_student_block(student))
    parts.append(
        "<div class=\"doc-body\">\n"
        f"  <p>This is a certified true copy of the diploma conferred upon "
        f"{_esc(student.get('name',''))} for the program of "
        f"{_esc(program)} completed in {_esc(school_year)} at "
        f"{_esc(UNIVERSITY_NAME)}.</p>\n"
        "</div>\n"
    )
    parts.append(_footer(1))
    return "\n".join(parts)


# Mapping of document type to renderer for convenient dispatch.
DOCUMENT_RENDERERS = {
    "certificate_of_enrollment": certificate_of_enrollment,
    "certificate_of_grades": certificate_of_grades,
    "transcript_of_records": transcript_of_records,
    "good_moral": good_moral,
    "diploma_copy": diploma_copy,
}


def render_document(doc_type: str, **context: Any) -> str:
    """Dispatch to the appropriate document renderer by type."""
    if doc_type not in DOCUMENT_RENDERERS:
        raise ValueError(f"unsupported document type: {doc_type!r}")
    return DOCUMENT_RENDERERS[doc_type](**context)


__all__ = [
    "UNIVERSITY_NAME", "certificate_of_enrollment", "certificate_of_grades",
    "transcript_of_records", "good_moral", "diploma_copy", "render_document",
    "DOCUMENT_RENDERERS",
]
