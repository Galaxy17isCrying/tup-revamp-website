"""Export a clearly labeled sample grade backup.

Run: python reports/grades_backup.py [--output path]
"""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

DEMO_STUDENT = {
    "name": "Alex Sample",
    "student_id": "SAMPLE-2026-001",
    "program": "Bachelor of Science in Information Technology",
    "college_code": "CIT",
    "year_level": 2,
}

DEMO_GRADES = [
    {"academic_year": "2025-2026", "semester": "1st Semester", "code": "IT101", "subject": "Introduction to Computing", "units": 3, "grade": "1.50"},
    {"academic_year": "2025-2026", "semester": "1st Semester", "code": "GE101", "subject": "Purposive Communication", "units": 3, "grade": "1.25"},
    {"academic_year": "2025-2026", "semester": "1st Semester", "code": "MATH101", "subject": "Mathematics in the Modern World", "units": 3, "grade": "2.00"},
    {"academic_year": "2025-2026", "semester": "2nd Semester", "code": "IT102", "subject": "Computer Programming 1", "units": 3, "grade": "1.75"},
    {"academic_year": "2025-2026", "semester": "2nd Semester", "code": "IT103", "subject": "Discrete Structures", "units": 3, "grade": "1.50"},
    {"academic_year": "2025-2026", "semester": "2nd Semester", "code": "ENG101", "subject": "Purposive Communication 2", "units": 3, "grade": "1.25"},
    {"academic_year": "2026-2027", "semester": "1st Semester", "code": "IT201", "subject": "Data Structures and Algorithms", "units": 3, "grade": "1.50"},
    {"academic_year": "2026-2027", "semester": "1st Semester", "code": "IT202", "subject": "Object-Oriented Programming", "units": 3, "grade": "1.75"},
]

DEMO_ENROLLMENT = [
    {"code": "IT203", "subject": "Database Management Systems", "section": "BSIT-2A", "units": 3, "schedule": "Mon/Wed 08:00-09:30", "room": "Lab 2"},
    {"code": "IT204", "subject": "Web Systems and Technologies", "section": "BSIT-2A", "units": 3, "schedule": "Tue/Thu 09:30-11:00", "room": "Lab 1"},
    {"code": "GE202", "subject": "Ethics", "section": "BSIT-2A", "units": 3, "schedule": "Mon/Wed 10:00-11:30", "room": "Room 204"},
    {"code": "PE202", "subject": "Physical Education 2", "section": "BSIT-2B", "units": 2, "schedule": "Fri 13:00-15:00", "room": "Gym"},
]


class GradesBackup:
    """Write sample academic history as portable JSON."""

    def __init__(self, student: dict, grades: list[dict]) -> None:
        self.student = student
        self.grades = grades

    def save(self, destination: Path) -> Path:
        destination.parent.mkdir(parents=True, exist_ok=True)
        backup = {
            "sample_data": True,
            "record_status": "DEMO ONLY - NOT AN OFFICIAL UNIVERSITY RECORD",
            "created_at_utc": datetime.now(timezone.utc).isoformat(),
            "student": self.student,
            "grades": self.grades,
        }
        destination.write_text(json.dumps(backup, indent=2) + "\n", encoding="utf-8")
        return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="Export a demo grades backup as JSON.")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "output" / "grades_backup_SAMPLE-2026-001.json")
    args = parser.parse_args()
    print(GradesBackup(DEMO_STUDENT, DEMO_GRADES).save(args.output))


if __name__ == "__main__":
    main()
