#!/usr/bin/env python3
"""Monthly ratings and visitor report (Excel + PDF).

    python reports/monthly_report.py                  # last month
    python reports/monthly_report.py --month 2026-12
"""
import argparse
import os
import pathlib
import ssl
from abc import ABC, abstractmethod
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from xml.sax.saxutils import escape

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Table, TableStyle

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANILA = timezone(timedelta(hours=8))


@dataclass(frozen=True)
class Month:
    start: date

    @classmethod
    def parse(cls, text):
        return cls(datetime.strptime(text, "%Y-%m").date())

    @classmethod
    def previous(cls, today=None):
        today = today or datetime.now(MANILA).date()
        return cls((today.replace(day=1) - timedelta(days=1)).replace(day=1))

    @property
    def end(self):
        """First day of the next month (exclusive)."""
        return (self.start + timedelta(days=32)).replace(day=1)

    def __str__(self):
        return self.start.strftime("%Y-%m")


@dataclass
class Section:
    title: str
    headers: list
    rows: list


class ReportData:
    """Turns raw database rows into the tables every exporter prints."""

    def __init__(self, month, ratings, visits):
        self.month, self.ratings, self.visits = month, ratings, visits

    def tables(self):
        stars = defaultdict(list)
        for area, value, _comment, _sent in self.ratings:
            stars[area].append(value)
        days, pages = defaultdict(lambda: [0, 0]), defaultdict(int)
        for day, page, views, visitors in self.visits:
            days[str(day)][0] += views
            days[str(day)][1] += visitors
            pages[page] += views
        return [
            Section("Ratings by area", ["Area", "Average", "Ratings"],
                   [[a, round(sum(s) / len(s), 2), len(s)] for a, s in sorted(stars.items())]),
            Section("Comments", ["Sent", "Area", "Stars", "Comment"],
                   [[str(sent), area, value, comment] for area, value, comment, sent in self.ratings if comment]),
            Section("Visits by day", ["Day", "Views", "Visitors"], [[d, *v] for d, v in sorted(days.items())]),
            Section("Visits by page", ["Page", "Views"], sorted(pages.items(), key=lambda item: -item[1])),
        ]


class Database:
    """Read-only access to the website's MySQL database, configured by the same .env file."""

    def __init__(self, settings):
        self.settings = settings

    @classmethod
    def from_env(cls, path=ROOT / ".env"):
        values = {}
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                key, found, value = line.partition("=")
                if found and not key.lstrip().startswith("#"):
                    values[key.strip()] = value.strip().strip("\"'")
        return cls({**values, **os.environ})

    def _ssl(self):
        get = self.settings.get
        if get("DB_SSL_CA"):
            return ssl.create_default_context(cafile=get("DB_SSL_CA"))
        if get("DB_SSL_ACCEPT_SELF_SIGNED") == "true":
            # Same rule as the website: only for a local development database.
            if get("DB_HOST", "localhost") not in ("localhost", "127.0.0.1", "::1") or get("NODE_ENV") == "production":
                raise SystemExit("DB_SSL_ACCEPT_SELF_SIGNED is allowed only for a local development database.")
            context = ssl.create_default_context()
            context.check_hostname, context.verify_mode = False, ssl.CERT_NONE
            return context
        return None

    def load(self, month):
        import pymysql  # imported here so the exporters can be tested without a database driver

        get = self.settings.get
        connection = pymysql.connect(
            host=get("DB_HOST", "localhost"), port=int(get("DB_PORT") or 3306), user=get("DB_USER", "root"),
            password=get("DB_PASSWORD", ""), database=get("DB_NAME", "chupi_uni"), charset="utf8mb4", ssl=self._ssl(),
        )
        with connection, connection.cursor() as cursor:
            cursor.execute("SET time_zone = '+08:00'")  # month boundaries in Manila time
            period = (month.start, month.end)
            cursor.execute("SELECT area, stars, comment, created_at FROM feedback "
                           "WHERE created_at >= %s AND created_at < %s ORDER BY created_at", period)
            ratings = cursor.fetchall()
            cursor.execute("SELECT day, page, views, visitors FROM site_visits WHERE day >= %s AND day < %s", period)
            return ReportData(month, ratings, cursor.fetchall())


class Exporter(ABC):
    extension: str

    def save(self, data, folder):
        folder = pathlib.Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"report-{data.month}.{self.extension}"
        self.write(data, path)
        return path

    @abstractmethod
    def write(self, data, path): ...


class ExcelExporter(Exporter):
    extension = "xlsx"

    def write(self, data, path):
        book = Workbook()
        book.remove(book.active)
        for table in data.tables():
            sheet = book.create_sheet(table.title)
            for r, row in enumerate([table.headers, *table.rows], 1):
                for c, value in enumerate(row, 1):
                    text = isinstance(value, str)
                    cell = sheet.cell(r, c, ILLEGAL_CHARACTERS_RE.sub("", value) if text else value)
                    if text:
                        cell.data_type = "s"  # comments are public input: never let "=..." run as a formula
                    cell.font = Font(name="Arial", bold=r == 1)
                    cell.alignment = Alignment(vertical="top", wrap_text=True)
            for index, header in enumerate(table.headers):
                sheet.column_dimensions["ABCD"[index]].width = 70 if header == "Comment" else 20
            sheet.freeze_panes = "A2"
        book.save(path)


class PdfExporter(Exporter):
    extension = "pdf"

    def write(self, data, path):
        styles = getSampleStyleSheet()
        story = [Paragraph(f"Coding University: monthly report, {data.month}", styles["Title"])]
        for table in data.tables():
            story.append(Paragraph(table.title, styles["Heading2"]))
            if not table.rows:
                story.append(Paragraph("Nothing recorded this month.", styles["Normal"]))
                continue
            # escape(): a comment containing "<" must print as text, not be read as markup.
            cells = [[Paragraph(escape(str(v)), styles["BodyText"]) for v in row] for row in [table.headers, *table.rows]]
            widths = [95, 50, 40, 266] if "Comment" in table.headers else None
            story.append(Table(cells, colWidths=widths, repeatRows=1, hAlign="LEFT", style=TableStyle([
                ("GRID", (0, 0), (-1, -1), 0.5, colors.grey), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f4c542")),
                ("VALIGN", (0, 0), (-1, -1), "TOP")])))
        SimpleDocTemplate(str(path), title=f"Monthly report {data.month}").build(story)


def main():
    parser = argparse.ArgumentParser(description="Monthly ratings and visitor report")
    parser.add_argument("--month", type=Month.parse, default=Month.previous(), help="YYYY-MM (default: last month)")
    parser.add_argument("--out", default=ROOT / "reports" / "out")
    args = parser.parse_args()
    data = Database.from_env().load(args.month)
    for exporter in (ExcelExporter(), PdfExporter()):
        print(f"Saved {exporter.save(data, args.out)}")


if __name__ == "__main__":
    main()
