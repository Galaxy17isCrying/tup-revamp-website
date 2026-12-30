"""Generate a sample unofficial transcript PDF.

Run: python reports/transcript_pdf.py [--output path]
"""
import argparse
from decimal import Decimal
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from grades_backup import DEMO_GRADES, DEMO_STUDENT


class TranscriptPdfExporter:
    """Create an unofficial sample transcript with a weighted grade average."""

    def __init__(self, student: dict, grades: list[dict]) -> None:
        self.student = student
        self.grades = grades

    def weighted_average(self) -> Decimal:
        total_units = sum(grade["units"] for grade in self.grades)
        if total_units == 0:
            return Decimal("0.00")
        weighted_sum = sum(
            Decimal(grade["grade"]) * grade["units"] for grade in self.grades
        )
        return (weighted_sum / total_units).quantize(Decimal("0.01"))

    def save(self, destination: Path) -> Path:
        destination.parent.mkdir(parents=True, exist_ok=True)
        styles = getSampleStyleSheet()
        document = SimpleDocTemplate(str(destination), pagesize=letter, title="Sample Unofficial Transcript")
        rows = [["A.Y.", "Semester", "Code", "Subject", "Units", "Grade"]]
        rows.extend([
            [grade["academic_year"], grade["semester"], grade["code"], grade["subject"], str(grade["units"]), grade["grade"]]
            for grade in self.grades
        ])
        table = Table(rows, colWidths=[0.78 * inch, 0.9 * inch, 0.55 * inch, 2.35 * inch, 0.42 * inch, 0.48 * inch], repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#5b1824")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#b8b0ad")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f5f1ed")]),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("ALIGN", (4, 1), (-1, -1), "CENTER"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
        ]))
        story = [
            Paragraph("SAMPLE UNOFFICIAL TRANSCRIPT", styles["Title"]),
            Paragraph("DEMO ONLY - NOT VALID FOR OFFICIAL OR EMPLOYMENT USE", styles["Heading2"]),
            Paragraph(f"{self.student['name']} | {self.student['student_id']}", styles["Normal"]),
            Paragraph(self.student["program"], styles["Normal"]),
            Spacer(1, 16),
            table,
            Spacer(1, 12),
            Paragraph(f"Sample weighted grade average: {self.weighted_average():.2f}", styles["Heading3"]),
        ]
        document.build(story)
        return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a demo unofficial transcript PDF.")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "output" / "transcript_SAMPLE-2026-001.pdf")
    args = parser.parse_args()
    print(TranscriptPdfExporter(DEMO_STUDENT, DEMO_GRADES).save(args.output))


if __name__ == "__main__":
    main()
