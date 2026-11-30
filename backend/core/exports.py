"""PDF and Excel reports: whole fleet and single vehicle."""

import re
from contextvars import ContextVar
from io import BytesIO
from pathlib import Path

from django.core.exceptions import ValidationError
from django.http import Http404, HttpResponse
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Vehicle
from .report_data import fleet_data, resolve_period, vehicle_data
from .tenancy import IsOrgAdmin, RequiresFeature, get_membership

LOGO = Path(__file__).resolve().parent / "assets" / "logo.png"
MOSS = colors.HexColor("#2E7D5B")
INK = colors.HexColor("#1A1E1F")
MUTED = colors.HexColor("#6B6860")
LINE = colors.HexColor("#E6E3DA")
ZEBRA = colors.HexColor("#F7F6F2")
RED = colors.HexColor("#9A2F1F")
AMBER = colors.HexColor("#8A6410")

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
CURRENCY = ContextVar("report_currency", default="ZAR")
SYMBOLS = {"ZAR": "R", "USD": "$"}


def symbol():
    return SYMBOLS.get(CURRENCY.get(), "R")


def money_fmt():
    return f'"{symbol()}" #,##0.00'


# ---------- small formatters ----------
def money(v):
    return symbol() + " " + f"{float(v or 0):,.2f}".replace(",", " ")


def num(v, places=1):
    return f"{float(v or 0):,.{places}f}".replace(",", " ")


def dstr(d):
    return d.strftime("%-d %b %Y") if d else ""


def status_text(row):
    if row["status"] == "overdue":
        return f"{-row['days_left']}d overdue"
    if row["status"] == "soon":
        return "Due today" if row["days_left"] == 0 else f"{row['days_left']}d left"
    return "Valid"


def type_label(record):
    return record.get_service_type_display() if hasattr(record, "get_service_type_display") else record.service_type


# ---------- Excel ----------
def _xl_table(ws, start_row, headers, rows, money_cols=(), num_cols=(), date_cols=(), total_for=()):
    """Writes a styled table. Returns the next free row."""
    fill = PatternFill("solid", fgColor="2E7D5B")
    for i, h in enumerate(headers, 1):
        c = ws.cell(row=start_row, column=i, value=h)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = fill
        c.alignment = Alignment(vertical="center", horizontal="right" if (i in money_cols or i in num_cols) else "left")
    r = start_row + 1
    for row in rows:
        for i, v in enumerate(row, 1):
            c = ws.cell(row=r, column=i, value=float(v) if hasattr(v, "quantize") else v)
            if i in money_cols:
                c.number_format = money_fmt()
            elif i in num_cols:
                c.number_format = "#,##0.0"
            elif i in date_cols:
                c.number_format = "d mmm yyyy"
        r += 1
    if total_for and rows:
        ws.cell(row=r, column=1, value="Total").font = Font(bold=True)
        for col in total_for:
            letter = get_column_letter(col)
            c = ws.cell(row=r, column=col, value=f"=SUM({letter}{start_row + 1}:{letter}{r - 1})")
            c.font = Font(bold=True)
            c.number_format = money_fmt() if col in money_cols else "#,##0.0"
        r += 1
    return r + 1


def _xl_widths(ws, widths):
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w


def _xl_summary(ws, title, org, period, pairs):
    ws["A1"] = title
    ws["A1"].font = Font(size=16, bold=True)
    ws["A2"] = f"{org.name} · {period}"
    ws["A3"] = f"Generated {dstr(timezone.localdate())} with DriveBase"
    ws["A2"].font = ws["A3"].font = Font(color="6B6860")
    r = 5
    for label, value, fmt in pairs:
        ws.cell(row=r, column=1, value=label).font = Font(bold=True)
        c = ws.cell(row=r, column=2, value=float(value) if hasattr(value, "quantize") else value)
        if fmt:
            c.number_format = fmt
        c.alignment = Alignment(horizontal="left")
        r += 1
    _xl_widths(ws, [28, 22])


def fleet_xlsx(org, period, data):
    wb = Workbook()
    t = data["totals"]
    ws = wb.active
    ws.title = "Summary"
    _xl_summary(ws, "Fleet report", org, period, [
        ("Vehicles", t["vehicles"], None),
        ("Fuel cost", t["fuel"], money_fmt()),
        ("Fuel (litres)", t["litres"], "#,##0.0"),
        ("Parts cost", t["parts"], money_fmt()),
        ("Labour cost", t["labour"], money_fmt()),
        ("Maintenance total", t["maintenance"], money_fmt()),
        ("Total running cost", t["total"], money_fmt()),
    ])

    ws = wb.create_sheet("Vehicles")
    headers = ["Registration", "Vehicle", "Driver", "Odometer (km)", "Fills", "Litres", "Fuel cost", "L/100 km",
               "Services", "Parts", "Labour", "Maintenance", "Total"]
    rows = [[r["reg"], r["label"], r["driver"], r["odometer"], r["fills"], r["litres"], r["fuel"],
             round(r["l100"], 1) if r["l100"] is not None else None, r["services"], r["parts"], r["labour"],
             r["maintenance"], r["total"]] for r in data["rows"]]
    _xl_table(ws, 1, headers, rows, money_cols={7, 10, 11, 12, 13}, num_cols={6, 8}, total_for=(6, 7, 10, 11, 12, 13))
    ws.freeze_panes = "A2"
    _xl_widths(ws, [16, 24, 20, 15, 8, 10, 14, 10, 10, 14, 14, 15, 15])

    ws = wb.create_sheet("Documents")
    rows = [[d["reg"], d["type"], d["expiry"], status_text(d), d["reference"]] for d in data["documents"]]
    _xl_table(ws, 1, ["Registration", "Document", "Expiry", "Status", "Reference"], rows, date_cols={3})
    ws.freeze_panes = "A2"
    _xl_widths(ws, [16, 26, 14, 16, 24])
    return wb


def vehicle_xlsx(org, vehicle, period, data):
    wb = Workbook()
    s = data["summary"]
    ws = wb.active
    ws.title = "Summary"
    _xl_summary(ws, f"Vehicle report · {vehicle.reg_number}", org, period, [
        ("Vehicle", s["label"] or vehicle.reg_number, None),
        ("Driver", s["driver"] or "Unassigned", None),
        ("Odometer (km)", s["odometer"], "#,##0"),
        ("Fuel cost", s["fuel"], money_fmt()),
        ("Fuel (litres)", s["litres"], "#,##0.0"),
        ("L/100 km", round(s["l100"], 1) if s["l100"] is not None else "n/a", "0.0"),
        ("Parts cost", s["parts"], money_fmt()),
        ("Labour cost", s["labour"], money_fmt()),
        ("Total running cost", s["total"], money_fmt()),
    ])

    ws = wb.create_sheet("Services")
    rows = [[x.date, type_label(x), x.description, x.supplier, x.odometer, x.parts_cost, x.labour_cost, x.total_cost]
            for x in data["services"]]
    _xl_table(ws, 1, ["Date", "Type", "Description", "Supplier", "Odometer (km)", "Parts", "Labour", "Total"],
              rows, money_cols={6, 7, 8}, date_cols={1}, total_for=(6, 7, 8))
    ws.freeze_panes = "A2"
    _xl_widths(ws, [14, 18, 34, 24, 15, 14, 14, 14])

    ws = wb.create_sheet("Fuel")
    rows = [[f.date, f.litres, f.amount, (f.amount / f.litres) if f.litres else None, f.odometer,
             f.driver.name if f.driver_id else "", f.station] for f in data["fuel"]]
    _xl_table(ws, 1, ["Date", "Litres", "Amount", "Price per litre", "Odometer (km)", "Driver", "Station"],
              rows, money_cols={3, 4}, num_cols={2}, date_cols={1}, total_for=(2, 3))
    ws.freeze_panes = "A2"
    _xl_widths(ws, [14, 10, 14, 16, 15, 22, 28])

    ws = wb.create_sheet("Documents")
    rows = [[d["type"], d["expiry"], status_text(d), d["reference"]] for d in data["documents"]]
    _xl_table(ws, 1, ["Document", "Expiry", "Status", "Reference"], rows, date_cols={2})
    ws.freeze_panes = "A2"
    _xl_widths(ws, [26, 14, 16, 24])
    return wb


# ---------- PDF ----------
_styles = getSampleStyleSheet()
H2 = ParagraphStyle("h2", parent=_styles["Heading3"], fontName="Helvetica-Bold", fontSize=10, textColor=INK,
                    spaceBefore=14, spaceAfter=6)
CELL = ParagraphStyle("cell", parent=_styles["BodyText"], fontName="Helvetica", fontSize=8.5, leading=10.5)
NOTE = ParagraphStyle("note", parent=CELL, textColor=MUTED, fontSize=8.5)


def _pdf_table(headers, rows, widths, right=(), bold_last=False):
    data = [headers] + rows
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    t.hAlign = "LEFT"
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), MOSS),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ZEBRA]),
    ]
    for c in right:
        style.append(("ALIGN", (c, 0), (c, -1), "RIGHT"))
    if bold_last and rows:
        style += [("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"), ("LINEABOVE", (0, -1), (-1, -1), 0.8, INK)]
    t.setStyle(TableStyle(style))
    return t


def _stat_cards(pairs, total_width_mm):
    n = len(pairs)
    w = total_width_mm / n
    label = ParagraphStyle("lbl", parent=CELL, fontSize=7.5, textColor=MUTED)
    value = ParagraphStyle("val", parent=CELL, fontName="Helvetica-Bold", fontSize=14, leading=17, textColor=INK)
    cells = [[Paragraph(l.upper(), label), Paragraph(v, value)] for l, v in pairs]
    t = Table([[[c[0], c[1]] for c in cells]], colWidths=[w * mm] * n)
    t.hAlign = "LEFT"
    t.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.6, LINE),
        ("INNERGRID", (0, 0), (-1, -1), 0.6, LINE),
        ("BACKGROUND", (0, 0), (-1, -1), ZEBRA),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
    ]))
    return t


def _page_decorations(org_name, title, generated):
    def draw(canvas, doc):
        w, h = doc.pagesize
        canvas.saveState()
        if LOGO.exists():
            canvas.drawImage(str(LOGO), 15 * mm, h - 20 * mm, width=38 * mm, height=38 * mm * 144 / 640,
                             mask="auto", preserveAspectRatio=True)
        else:
            canvas.setFont("Helvetica-Bold", 14)
            canvas.setFillColor(INK)
            canvas.drawString(15 * mm, h - 16 * mm, "DriveBase")
        canvas.setFillColor(INK)
        canvas.setFont("Helvetica-Bold", 11)
        canvas.drawRightString(w - 15 * mm, h - 14 * mm, title)
        canvas.setFont("Helvetica", 9)
        canvas.setFillColor(MUTED)
        canvas.drawRightString(w - 15 * mm, h - 19 * mm, org_name)
        canvas.setStrokeColor(LINE)
        canvas.line(15 * mm, h - 23 * mm, w - 15 * mm, h - 23 * mm)
        canvas.setFont("Helvetica", 8)
        canvas.drawString(15 * mm, 9 * mm, f"Generated {generated} with DriveBase")
        canvas.drawRightString(w - 15 * mm, 9 * mm, f"Page {doc.page}")
        canvas.restoreState()

    return draw


def _build_pdf(pagesize, org, title, period, story):
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=pagesize, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=30 * mm, bottomMargin=16 * mm, title=title, author="DriveBase")
    draw = _page_decorations(org.name, f"{title} · {period}", dstr(timezone.localdate()))
    doc.build(story, onFirstPage=draw, onLaterPages=draw)
    return buf.getvalue()


def _doc_rows(documents):
    out = []
    for d in documents:
        out.append([d["reg"], d["type"], dstr(d["expiry"]), status_text(d)])
    return out


def fleet_pdf(org, period, data):
    t = data["totals"]
    story = [
        _stat_cards([
            ("Vehicles", str(t["vehicles"])),
            ("Fuel", money(t["fuel"])),
            ("Maintenance", money(t["maintenance"])),
            ("Total running cost", money(t["total"])),
        ], 267),
        Paragraph("COST BY VEHICLE", H2),
    ]
    rows = [[
        Paragraph(f"<b>{r['reg']}</b><br/><font color='#6B6860'>{r['label']}</font>" if r["label"] else f"<b>{r['reg']}</b>", CELL),
        Paragraph(r["driver"] or "-", CELL),
        num(r["litres"], 0), money(r["fuel"]),
        num(r["l100"]) if r["l100"] is not None else "-",
        money(r["parts"]), money(r["labour"]), money(r["maintenance"]), money(r["total"]),
    ] for r in data["rows"]]
    if rows:
        rows.append(["Total", "", num(t["litres"], 0), money(t["fuel"]), "", money(t["parts"]),
                     money(t["labour"]), money(t["maintenance"]), money(t["total"])])
        story.append(_pdf_table(
            ["Vehicle", "Driver", "Litres", "Fuel", "L/100 km", "Parts", "Labour", "Maintenance", "Total"],
            rows, [52, 30, 20, 27, 20, 26, 26, 28, 32], right=(2, 3, 4, 5, 6, 7, 8), bold_last=True))
    else:
        story.append(Paragraph("No vehicles yet.", NOTE))
    story.append(Spacer(1, 4))
    story.append(Paragraph("L/100 km needs at least two fills with an odometer reading in the period.", NOTE))

    story.append(Paragraph("DOCUMENTS NEEDING ATTENTION", H2))
    if data["documents"]:
        story.append(_pdf_table(["Vehicle", "Document", "Expiry", "Status"], _doc_rows(data["documents"]), [50, 70, 40, 40]))
    else:
        story.append(Paragraph("All documents are in date.", NOTE))
    return _build_pdf(landscape(A4), org, "Fleet report", period, story)


def vehicle_pdf(org, vehicle, period, data):
    s = data["summary"]
    story = [
        Paragraph(f"<b>{vehicle.reg_number}</b>  <font color='#6B6860'>{s['label']}</font>", ParagraphStyle(
            "veh", parent=CELL, fontSize=14, leading=18, spaceAfter=4)),
        Paragraph(
            f"Driver: {s['driver'] or 'Unassigned'} &nbsp;·&nbsp; Odometer: {num(s['odometer'], 0)} km", NOTE),
        Spacer(1, 8),
        _stat_cards([
            ("Fuel", money(s["fuel"])),
            ("Maintenance", money(s["maintenance"])),
            ("Total", money(s["total"])),
            ("L/100 km", num(s["l100"]) if s["l100"] is not None else "n/a"),
        ], 180),
        Paragraph("SERVICES", H2),
    ]
    if data["services"]:
        rows = [[
            dstr(x.date), type_label(x),
            Paragraph((x.description or "") + (f"<br/><font color='#6B6860'>{x.supplier}</font>" if x.supplier else ""), CELL),
            money(x.parts_cost), money(x.labour_cost), money(x.total_cost),
        ] for x in data["services"]]
        rows.append(["Total", "", "", money(s["parts"]), money(s["labour"]), money(s["maintenance"])])
        story.append(_pdf_table(["Date", "Type", "Details", "Parts", "Labour", "Total"], rows,
                                [22, 28, 62, 22, 22, 24], right=(3, 4, 5), bold_last=True))
    else:
        story.append(Paragraph("No services in this period.", NOTE))

    story.append(Paragraph("FUEL", H2))
    if data["fuel"]:
        rows = [[
            dstr(f.date), num(f.litres), money(f.amount), money(f.amount / f.litres) if f.litres else "-",
            num(f.odometer, 0) if f.odometer else "-", f.driver.name if f.driver_id else "-",
            Paragraph(f.station or "-", CELL),
        ] for f in data["fuel"]]
        rows.append(["Total", num(s["litres"]), money(s["fuel"]), "", "", "", ""])
        story.append(_pdf_table(["Date", "Litres", "Amount", "Per litre", "Odometer", "Driver", "Station"], rows,
                                [22, 18, 26, 22, 22, 30, 40], right=(1, 2, 3, 4), bold_last=True))
    else:
        story.append(Paragraph("No fuel logged in this period.", NOTE))

    story.append(Paragraph("DOCUMENTS", H2))
    if data["documents"]:
        rows = [[d["type"], dstr(d["expiry"]), d["reference"] or "-", status_text(d)] for d in data["documents"]]
        story.append(_pdf_table(["Document", "Expiry", "Reference", "Status"], rows, [60, 35, 50, 35]))
    else:
        story.append(Paragraph("No documents recorded.", NOTE))
    return _build_pdf(A4, org, "Vehicle report", period, story)


# ---------- API ----------
def _file_response(payload, kind, filename):
    resp = HttpResponse(payload, content_type="application/pdf" if kind == "pdf" else XLSX)
    resp["Content-Disposition"] = f'attachment; filename="{filename}.{kind}"'
    resp["Cache-Control"] = "no-store"
    return resp


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _workbook_bytes(wb):
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


class ReportBase(APIView):
    """Managers on a plan that includes exports. ?type=pdf|xlsx and ?year=2026|all."""

    permission_classes = [IsOrgAdmin, RequiresFeature("exports")]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "export"

    def params(self, request):
        kind = request.query_params.get("type", "pdf")
        if kind not in ("pdf", "xlsx"):
            return None, None, Response({"detail": "type must be pdf or xlsx."}, status=400)
        year = request.query_params.get("year", "")
        if year and year != "all" and not (year.isdigit() and 1990 <= int(year) <= 2100):
            return None, None, Response({"detail": "year must be a four-digit year or 'all'."}, status=400)
        return kind, resolve_period(year), None


class FleetReportView(ReportBase):
    def get(self, request):
        kind, period, error = self.params(request)
        if error:
            return error
        start, end, label = period
        org = get_membership(request).organization
        CURRENCY.set(org.currency)
        data = fleet_data(org, start, end)
        payload = fleet_pdf(org, label, data) if kind == "pdf" else _workbook_bytes(fleet_xlsx(org, label, data))
        return _file_response(payload, kind, f"drivebase-fleet-{_slug(label)}")


class VehicleReportView(ReportBase):
    def get(self, request, pk):
        kind, period, error = self.params(request)
        if error:
            return error
        start, end, label = period
        org = get_membership(request).organization
        CURRENCY.set(org.currency)
        try:
            vehicle = Vehicle.objects.select_related("driver").get(pk=pk, organization=org, is_deleted=False)
        except (Vehicle.DoesNotExist, ValidationError, ValueError):
            raise Http404
        data = vehicle_data(org, vehicle, start, end)
        if kind == "pdf":
            payload = vehicle_pdf(org, vehicle, label, data)
        else:
            payload = _workbook_bytes(vehicle_xlsx(org, vehicle, label, data))
        return _file_response(payload, kind, f"drivebase-{_slug(vehicle.reg_number)}-{_slug(label)}")
