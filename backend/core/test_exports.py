from datetime import date
from decimal import Decimal
from io import BytesIO

from openpyxl import load_workbook

from accounts.models import Organization, Plan, Subscription
from core.models import Driver, FuelLog, ServiceRecord, Vehicle, VehicleDocument
from core.tests import Base

FLEET = "/api/reports/fleet/"


class ExportBase(Base):
    def setUp(self):
        super().setUp()
        self.a = self.signup(email="a@a.co.za", company="Acme Logistics")
        self.b = self.signup(email="b@b.co.za", company="Org B")
        self.org = Organization.objects.get(name="Acme Logistics")
        self.driver = Driver.objects.create(organization=self.org, name="Sipho Mokoena")
        self.v1 = Vehicle.objects.create(organization=self.org, reg_number="DX41TKGP", name="Tractor unit",
                                         year=2019, odometer=152300, driver=self.driver)
        self.v2 = Vehicle.objects.create(organization=self.org, reg_number="JM08RVGP")
        ServiceRecord.objects.create(organization=self.org, vehicle=self.v1, date=date(2026, 11, 20),
                                     service_type="brakes", description="Front pads", supplier="Brake City",
                                     parts_cost=Decimal("1850.50"), labour_cost=Decimal("650.00"))
        ServiceRecord.objects.create(organization=self.org, vehicle=self.v1, date=date(2025, 9, 18),
                                     service_type="tyres", parts_cost=Decimal("28400"), labour_cost=Decimal("1200"))
        FuelLog.objects.create(organization=self.org, vehicle=self.v1, driver=self.driver, date=date(2026, 11, 1),
                               odometer=150000, litres=Decimal("200"), amount=Decimal("4600"))
        FuelLog.objects.create(organization=self.org, vehicle=self.v1, driver=self.driver, date=date(2026, 11, 20),
                               odometer=150500, litres=Decimal("210"), amount=Decimal("4830"), station="Engen")
        VehicleDocument.objects.create(organization=self.org, vehicle=self.v1, doc_type="licence_disc",
                                       expiry_date=date(2026, 11, 12))
        self.auth(self.a)

    def get(self, url, **params):
        return self.client.get(url, params)


class ReportContentTests(ExportBase):
    def test_fleet_pdf_downloads(self):
        res = self.get(FLEET, type="pdf", year=2026)
        self.assertEqual(res.status_code, 200, res.content[:200])
        self.assertEqual(res["Content-Type"], "application/pdf")
        self.assertTrue(res.content.startswith(b"%PDF"))
        self.assertIn("drivebase-fleet-2026.pdf", res["Content-Disposition"])

    def test_fleet_xlsx_numbers_are_right(self):
        res = self.get(FLEET, type="xlsx", year=2026)
        self.assertEqual(res.status_code, 200)
        wb = load_workbook(BytesIO(res.content))
        self.assertEqual(wb.sheetnames, ["Summary", "Vehicles", "Documents"])
        summary = {r[0].value: r[1].value for r in wb["Summary"].iter_rows(min_row=5) if r[0].value}
        self.assertEqual(summary["Vehicles"], 2)
        self.assertEqual(summary["Fuel cost"], 9430.0)
        self.assertEqual(summary["Parts cost"], 1850.5)       # the 2025 tyres are outside the period
        self.assertEqual(summary["Labour cost"], 650.0)
        self.assertEqual(summary["Total running cost"], 9430.0 + 2500.5)
        vehicles = list(wb["Vehicles"].iter_rows(min_row=2, values_only=True))
        first = vehicles[0]
        self.assertEqual(first[0], "DX41TKGP")
        self.assertEqual(first[7], 42.0)                       # 210 L over 500 km
        self.assertEqual(wb["Documents"]["A2"].value, "DX41TKGP")

    def test_all_time_includes_old_services(self):
        res = self.get(FLEET, type="xlsx", year="all")
        wb = load_workbook(BytesIO(res.content))
        summary = {r[0].value: r[1].value for r in wb["Summary"].iter_rows(min_row=5) if r[0].value}
        self.assertEqual(summary["Parts cost"], 1850.5 + 28400.0)

    def test_vehicle_reports(self):
        pdf = self.get(f"/api/reports/vehicle/{self.v1.id}/", type="pdf", year=2026)
        self.assertEqual(pdf.status_code, 200)
        self.assertTrue(pdf.content.startswith(b"%PDF"))
        xl = self.get(f"/api/reports/vehicle/{self.v1.id}/", type="xlsx", year=2026)
        wb = load_workbook(BytesIO(xl.content))
        self.assertEqual(wb.sheetnames, ["Summary", "Services", "Fuel", "Documents"])
        services = list(wb["Services"].iter_rows(min_row=2, values_only=True))
        self.assertEqual(len([s for s in services if s[1]]), 1)
        self.assertEqual(len(list(wb["Fuel"].iter_rows(min_row=2, values_only=True))) >= 2, True)

    def test_empty_fleet_still_produces_files(self):
        self.auth(self.b)
        for kind in ("pdf", "xlsx"):
            self.assertEqual(self.get(FLEET, type=kind).status_code, 200)


class ReportAccessTests(ExportBase):
    def test_bad_params(self):
        self.assertEqual(self.get(FLEET, type="doc").status_code, 400)
        self.assertEqual(self.get(FLEET, year="abcd").status_code, 400)
        self.assertEqual(self.get(FLEET, year="1800").status_code, 400)

    def test_starter_plan_cannot_export(self):
        Subscription.objects.filter(organization=self.org).update(plan=Plan.objects.get(code="starter"))
        self.assertEqual(self.get(FLEET).status_code, 403)
        self.assertEqual(self.get(f"/api/reports/vehicle/{self.v1.id}/").status_code, 403)

    def test_other_orgs_vehicle_is_404(self):
        self.auth(self.b)
        self.assertEqual(self.get(f"/api/reports/vehicle/{self.v1.id}/").status_code, 404)

    def test_unknown_or_malformed_vehicle_is_404(self):
        self.assertEqual(self.get("/api/reports/vehicle/not-a-uuid/").status_code, 404)
        self.assertEqual(self.get("/api/reports/vehicle/00000000-0000-0000-0000-000000000000/").status_code, 404)

    def test_requires_login(self):
        self.client.credentials()
        self.assertEqual(self.get(FLEET).status_code, 401)

    def test_driver_role_cannot_export(self):
        from accounts.models import Membership, User

        user = User.objects.create_user(email="d@a.co.za", password="x" * 12)
        Membership.objects.create(user=user, organization=self.org, role=Membership.Role.DRIVER)
        res = self.client.post("/api/auth/login/", {"email": "d@a.co.za", "password": "x" * 12}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        self.assertEqual(self.get(FLEET).status_code, 403)
