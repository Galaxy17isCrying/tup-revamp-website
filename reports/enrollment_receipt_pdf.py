"""Generate a sample enrollment confirmation PDF (not proof of payment).

Run: python reports/enrollment_receipt_pdf.py [--output path]
"""
import argparse
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from grades_backup import DEMO_ENROLLMENT, DEMO_STUDENT


class EnrollmentReceiptExporter:
    """Create a demo enrollment confirmation from sample course data."""

    def __init__(self, student: dict, courses: list[dict]) -> None:
        self.student = student
        self.courses = courses

    def save(self, destination: Path) -> Path:
        destination.parent.mkdir(parents=True, exist_ok=True)
        styles = getSampleStyleSheet()
        document = SimpleDocTemplate(str(destination), pagesize=letter, title="Sample Enrollment Confirmation")
        rows = [["Code", "Course", "Section", "Schedule", "Units"]]
        rows.extend([
            [course["code"], course["subject"], course["section"], course["schedule"], str(course["units"])]
            for course in self.courses
        ])
        table = Table(rows, colWidths=[0.65 * inch, 2.05 * inch, 0.75 * inch, 1.55 * inch, 0.48 * inch], repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#5b1824")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#b8b0ad")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f5f1ed")]),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
        ]))
        total_units = sum(course["units"] for course in self.courses)
        story = [
            Paragraph("SAMPLE ENROLLMENT CONFIRMATION", styles["Title"]),
            Paragraph("DEMO ONLY - NOT AN OFFICIAL UNIVERSITY RECORD OR PROOF OF PAYMENT", styles["Heading2"]),
            Paragraph(f"Reference: DEMO-ENR-{self.student['student_id']}", styles["Normal"]),
            Paragraph(f"Student: {self.student['name']} ({self.student['student_id']})", styles["Normal"]),
            Paragraph("Academic year: 2026-2027 | Semester: 2nd Semester", styles["Normal"]),
            Spacer(1, 16),
            table,
            Spacer(1, 12),
            Paragraph(f"Total enrolled units: {total_units}", styles["Heading3"]),
        ]
        document.build(story)
        return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a demo enrollment confirmation PDF.")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "output" / "enrollment_SAMPLE-2026-001.pdf")
    args = parser.parse_args()
    print(EnrollmentReceiptExporter(DEMO_STUDENT, DEMO_ENROLLMENT).save(args.output))


if __name__ == "__main__":
    main()
