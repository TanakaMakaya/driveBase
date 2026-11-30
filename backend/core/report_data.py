"""Gathers and totals the numbers that go into exported reports."""

from datetime import date
from decimal import Decimal

from django.utils import timezone

from .documents import days_left, status_for
from .models import FuelLog, ServiceRecord, Vehicle, VehicleDocument

ZERO = Decimal("0")


def resolve_period(year_param):
    """'2026' -> that calendar year; 'all' -> everything. Returns (start, end, label)."""
    if year_param == "all":
        return None, None, "All time"
    year = int(year_param) if year_param and year_param.isdigit() else timezone.localdate().year
    return date(year, 1, 1), date(year, 12, 31), str(year)


def _in_period(qs, start, end):
    if start:
        qs = qs.filter(date__gte=start)
    if end:
        qs = qs.filter(date__lte=end)
    return qs


def litres_per_100km(fills):
    """From fills with odometer readings: the first only marks the start of the distance."""
    with_odo = sorted((f for f in fills if f.odometer), key=lambda f: f.odometer)
    if len(with_odo) < 2:
        return None
    distance = with_odo[-1].odometer - with_odo[0].odometer
    if distance <= 0:
        return None
    litres = sum((f.litres for f in with_odo[1:]), ZERO)
    return float(litres) / distance * 100


def vehicle_label(v):
    return " ".join(x for x in [v.name, str(v.year) if v.year else ""] if x)


def vehicle_summary(vehicle, services, fills):
    parts = sum((s.parts_cost for s in services), ZERO)
    labour = sum((s.labour_cost for s in services), ZERO)
    fuel_cost = sum((f.amount for f in fills), ZERO)
    litres = sum((f.litres for f in fills), ZERO)
    return {
        "reg": vehicle.reg_number,
        "label": vehicle_label(vehicle),
        "driver": vehicle.driver.name if vehicle.driver_id else "",
        "odometer": vehicle.odometer,
        "services": len(services),
        "parts": parts,
        "labour": labour,
        "maintenance": parts + labour,
        "fills": len(fills),
        "litres": litres,
        "fuel": fuel_cost,
        "l100": litres_per_100km(fills),
        "total": parts + labour + fuel_cost,
    }


def document_rows(docs):
    rows = []
    for d in docs:
        n = days_left(d.expiry_date)
        rows.append({
            "reg": d.vehicle.reg_number,
            "type": d.get_doc_type_display(),
            "expiry": d.expiry_date,
            "days_left": n,
            "status": status_for(n),
            "reference": d.reference,
        })
    return rows


def fleet_data(org, start, end):
    vehicles = list(Vehicle.objects.filter(organization=org, is_deleted=False).select_related("driver"))
    services = _in_period(
        ServiceRecord.objects.filter(organization=org, is_deleted=False, vehicle__is_deleted=False), start, end
    )
    fuel = _in_period(FuelLog.objects.filter(organization=org, is_deleted=False, vehicle__is_deleted=False), start, end)

    services_by, fuel_by = {}, {}
    for s in services:
        services_by.setdefault(s.vehicle_id, []).append(s)
    for f in fuel:
        fuel_by.setdefault(f.vehicle_id, []).append(f)

    rows = [vehicle_summary(v, services_by.get(v.id, []), fuel_by.get(v.id, [])) for v in vehicles]
    rows.sort(key=lambda r: (-r["total"], r["reg"]))

    totals = {
        k: sum((r[k] for r in rows), ZERO)
        for k in ("parts", "labour", "maintenance", "litres", "fuel", "total")
    }
    totals["vehicles"] = len(rows)
    totals["services"] = sum(r["services"] for r in rows)
    totals["fills"] = sum(r["fills"] for r in rows)

    docs = VehicleDocument.objects.filter(
        organization=org, is_deleted=False, vehicle__is_deleted=False
    ).select_related("vehicle").order_by("expiry_date")
    documents = [d for d in document_rows(docs) if d["status"] != "valid"]
    return {"rows": rows, "totals": totals, "documents": documents}


def vehicle_data(org, vehicle, start, end):
    services = list(
        _in_period(ServiceRecord.objects.filter(organization=org, vehicle=vehicle, is_deleted=False), start, end)
        .order_by("-date", "-created_at")
    )
    fills = list(
        _in_period(FuelLog.objects.filter(organization=org, vehicle=vehicle, is_deleted=False), start, end)
        .select_related("driver")
        .order_by("-date", "-created_at")
    )
    docs = VehicleDocument.objects.filter(organization=org, vehicle=vehicle, is_deleted=False).select_related("vehicle")
    return {
        "summary": vehicle_summary(vehicle, services, fills),
        "services": services,
        "fuel": fills,
        "documents": document_rows(docs.order_by("expiry_date")),
    }
