import tempfile
import unittest
from datetime import date

from openpyxl import load_workbook

from monthly_report import ExcelExporter, Month, PdfExporter, ReportData


class ReportTest(unittest.TestCase):
    data = ReportData(Month.parse("2026-12"),
                      [("COE", 5, "=HYPERLINK(\"x\")", "t"), ("COE", 4, "<b>unclosed \x01", "t"), ("CLA", 2, "", "t")],
                      [("2026-12-01", "/", 3, 1), ("2026-12-01", "COE", 2, 0)])

    def test_months(self):
        self.assertEqual(str(Month.previous(date(2027, 1, 15))), "2026-12")
        self.assertEqual(Month.parse("2026-12").end, date(2027, 1, 1))

    def test_totals(self):
        ratings, comments, days, pages = self.data.tables()
        self.assertEqual(ratings.rows, [["CLA", 2.0, 1], ["COE", 4.5, 2]])
        self.assertEqual(len(comments.rows), 2)
        self.assertEqual(days.rows, [["2026-12-01", 5, 1]])
        self.assertEqual(pages.rows, [("/", 3), ("COE", 2)])

    def test_files_and_hostile_comments(self):
        with tempfile.TemporaryDirectory() as folder:
            book = load_workbook(ExcelExporter().save(self.data, folder))
            self.assertEqual(book["Comments"]["D2"].data_type, "s")
            self.assertTrue(PdfExporter().save(self.data, folder).read_bytes().startswith(b"%PDF"))
            PdfExporter().save(ReportData(Month.parse("2026-11"), [], []), folder)


if __name__ == "__main__":
    unittest.main()
