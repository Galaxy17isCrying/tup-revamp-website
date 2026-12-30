"""Generate a sample weekly class schedule PDF.

Run: python reports/schedule_pdf.py [--output path]
"""
import argparse
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from grades_backup import DEMO_ENROLLMENT, DEMO_STUDENT


class SchedulePdfExporter:
    """Create a demo weekly schedule."""

    def __init__(self, student: dict, courses: list[dict]) -> None:
        self.student = student
        self.courses = courses

    def save(self, destination: Path) -> Path:
        destination.parent.mkdir(parents=True, exist_ok=True)
        styles = getSampleStyleSheet()
        document = SimpleDocTemplate(str(destination), pagesize=landscape(letter), title="Sample Class Schedule")
        rows = [["Course", "Section", "Meeting time", "Room", "Units"]]
        rows.extend([
            [f"{course['code']} - {course['subject']}", course["section"], course["schedule"], course["room"], str(course["units"])]
            for course in self.courses
        ])
        table = Table(rows, colWidths=[2.5 * inch, 1.1 * inch, 2.0 * inch, 1.5 * inch, 0.55 * inch], repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#5b1824")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#b8b0ad")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f5f1ed")]),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
            ("TOPPADDING", (0, 0), (-1, -1), 9),
        ]))
        story = [
            Paragraph("SAMPLE WEEKLY CLASS SCHEDULE", styles["Title"]),
            Paragraph("DEMO ONLY - CHECK THE OFFICIAL PORTAL FOR CURRENT SCHEDULES", styles["Heading2"]),
            Paragraph(f"{self.student['name']} | {self.student['student_id']} | 2026-2027, 2nd Semester", styles["Normal"]),
            Spacer(1, 16),
            table,
        ]
        document.build(story)
        return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a demo weekly schedule PDF.")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "output" / "schedule_SAMPLE-2026-001.pdf")
    args = parser.parse_args()
    print(SchedulePdfExporter(DEMO_STUDENT, DEMO_ENROLLMENT).save(args.output))


if __name__ == "__main__":
    main()
