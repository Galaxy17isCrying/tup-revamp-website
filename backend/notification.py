#!/usr/bin/env python3
"""
Chupi University - notifications (backend, Python).

Lightweight notification helpers: rendering email/plain-text messages for
common admission and registrar events, plus a pluggable sender interface.
No messages are actually sent unless a concrete ``Sender`` is configured,
which keeps this module safe to import and unit test without an SMTP server.

Stdlib only.
"""

from __future__ import annotations

from typing import Optional

UNIVERSITY_NAME = "Chupi University - Manila"
UNIVERSITY_ADDRESS = "Manila Campus, Philippines"
SUPPORT_EMAIL = "registrar@chupi-university.example"


class NotificationError(Exception):
    pass


def render_admission_confirmation(applicant_name: str,
                                  reference_number: str,
                                  program: str) -> str:
    """Render an admission application confirmation message."""
    return (
        f"Subject: Application Received - {reference_number}\n"
        f"To: {applicant_name} <applicant@example.local>\n"
        f"\n"
        f"Dear {applicant_name},\n"
        f"\n"
        f"Thank you for applying to {UNIVERSITY_NAME}. Your application has been\n"
        f"received and is now being processed by the Admissions Office.\n"
        f"\n"
        f"  Reference Number: {reference_number}\n"
        f"  Program: {program}\n"
        f"  University: {UNIVERSITY_NAME}\n"
        f"\n"
        f"Keep your reference number safe - you will need it to check your\n"
        f"application status and schedule your entrance examination.\n"
        f"\n"
        f"If you have questions, contact the Admissions Office at {SUPPORT_EMAIL}.\n"
        f"\n"
        f"Sincerely,\n"
        f"Admissions Office\n"
        f"{UNIVERSITY_NAME}\n"
        f"{UNIVERSITY_ADDRESS}\n"
    )


def render_entrance_exam_schedule(applicant_name: str,
                                  reference_number: str,
                                  exam_date: str,
                                  venue: str) -> str:
    """Render an entrance examination schedule notice."""
    return (
        f"Subject: Entrance Examination Schedule - {reference_number}\n"
        f"To: {applicant_name} <applicant@example.local>\n"
        f"\n"
        f"Dear {applicant_name},\n"
        f"\n"
        f"Your entrance examination has been scheduled for {UNIVERSITY_NAME}.\n"
        f"\n"
        f"  Reference Number: {reference_number}\n"
        f"  Exam Date: {exam_date}\n"
        f"  Venue: {venue}\n"
        f"\n"
        f"Please bring a valid ID and your printed examination permit. Arrive at\n"
        f"least 30 minutes before the scheduled start time.\n"
        f"\n"
        f"Good luck!\n"
        f"\n"
        f"Sincerely,\n"
        f"Admissions Office\n"
        f"{UNIVERSITY_NAME}\n"
    )


def render_qualification_letter(applicant_name: str,
                                reference_number: str,
                                program: str) -> str:
    """Render a qualification (admitted) letter."""
    return (
        f"Subject: Offer of Admission - {reference_number}\n"
        f"To: {applicant_name} <applicant@example.local>\n"
        f"\n"
        f"Dear {applicant_name},\n"
        f"\n"
        f"Congratulations! The Admissions Office is pleased to offer you\n"
        f"admission to {UNIVERSITY_NAME} for the {program} program.\n"
        f"\n"
        f"  Reference Number: {reference_number}\n"
        f"  Program: {program}\n"
        f"\n"
        f"Please complete your enrollment within the deadline stated in the\n"
        f"enrollment portal to secure your slot.\n"
        f"\n"
        f"Welcome to the university!\n"
        f"\n"
        f"Sincerely,\n"
        f"Admissions Office\n"
        f"{UNIVERSITY_NAME}\n"
    )


class Sender:
    """Pluggable message sender. Subclass and override ``send``."""

    def send(self, message: str, recipient: Optional[str] = None) -> bool:
        """Send ``message`` to ``recipient``. Return True on success."""
        raise NotificationError("sender not implemented")


class SmtpSender(Sender):
    """SMTP sender (requires smtplib configuration)."""

    def __init__(self, host: str, port: int = 587,
                 username: Optional[str] = None,
                 password: Optional[str] = None,
                 use_tls: bool = True):
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.use_tls = use_tls

    def send(self, message: str, recipient: Optional[str] = None) -> bool:
        import smtplib  # noqa: WPS433 (deferred import)
        try:
            with smtplib.SMTP(self.host, self.port, timeout=10) as smtp:
                if self.use_tls:
                    smtp.starttls()
                if self.username and self.password:
                    smtp.login(self.username, self.password)
                smtp.sendmail(self.username or SUPPORT_EMAIL,
                              recipient or SUPPORT_EMAIL, message)
            return True
        except Exception:
            return False


class ConsoleSender(Sender):
    """Sender that prints messages to stdout (for development/testing)."""

    def send(self, message: str, recipient: Optional[str] = None) -> bool:
        print("-" * 70)
        print(message.rstrip())
        print("-" * 70)
        return True


__all__ = [
    "UNIVERSITY_NAME", "NotificationError",
    "render_admission_confirmation", "render_entrance_exam_schedule",
    "render_qualification_letter", "Sender", "SmtpSender", "ConsoleSender",
]
