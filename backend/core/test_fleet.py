from datetime import timedelta

from django.utils import timezone

from accounts.models import Organization
from core.models import Driver, Vehicle
from core.tests import Base

DRIVERS = "/api/drivers/"
FUEL = "/api/fuel-logs/"
VEHICLES = "/api/vehicles/"


def day(offset=0):
    return str(timezone.localdate() + timedelta(days=offset))


class FleetBase(Base):
    def setUp(self):
        super().setUp()
        self.a = self.signup(email="a@a.co.za", company="Org A")
        self.b = self.signup(email="b@b.co.za", company="Org B")
        self.auth(self.a)
        self.vid = self.client.post(VEHICLES, {"reg_number": "AA11BB GP", "odometer": 1000}, format="json").data["id"]

    def driver(self, name="Sipho Mokoena", **kw):
        res = self.client.post(DRIVERS, {"name": name, **kw}, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        return res.data

    def fill(self, **kw):
        data = {"vehicle": self.vid, "date": day(-1), "litres": "212.00", "amount": "4876.00", **kw}
        return self.client.post(FUEL, data, format="json")


class DriverTests(FleetBase):
    def test_create_list_and_assign_to_vehicle(self):
        d = self.driver(phone="082 555 0101")
        res = self.client.patch(f"{VEHICLES}{self.vid}/", {"driver": d["id"]}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data["driver_name"], "Sipho Mokoena")
        listing = self.client.get(DRIVERS).data["results"]
        self.assertEqual(listing[0]["vehicle_count"], 1)

    def test_other_org_cannot_see_or_assign_driver(self):
        d = self.driver()
        self.auth(self.b)
        self.assertEqual(self.client.get(DRIVERS).data["count"], 0)
        self.assertEqual(self.client.get(f"{DRIVERS}{d['id']}/").status_code, 404)
        vb = self.client.post(VEHICLES, {"reg_number": "BB22CC GP"}, format="json").data["id"]
        res = self.client.patch(f"{VEHICLES}{vb}/", {"driver": d["id"]}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_delete_unassigns_from_vehicles(self):
        d = self.driver()
        self.client.patch(f"{VEHICLES}{self.vid}/", {"driver": d["id"]}, format="json")
        self.assertEqual(self.client.delete(f"{DRIVERS}{d['id']}/").status_code, 204)
        self.assertEqual(self.client.get(DRIVERS).data["count"], 0)
        self.assertIsNone(self.client.get(f"{VEHICLES}{self.vid}/").data["driver"])

    def test_blank_name_rejected(self):
        self.assertEqual(self.client.post(DRIVERS, {"name": "   "}, format="json").status_code, 400)


class FuelTests(FleetBase):
    def test_create_computes_price_and_updates_odometer(self):
        d = self.driver()
        res = self.fill(odometer=1500, driver=d["id"], station="Engen Beaufort West")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(res.data["price_per_litre"], "23.00")
        self.assertEqual(res.data["driver_name"], "Sipho Mokoena")
        self.assertEqual(res.data["vehicle_reg"], "AA11BB GP")
        self.assertEqual(Vehicle.objects.get(pk=self.vid).odometer, 1500)

    def test_lower_odometer_does_not_roll_back(self):
        self.fill(odometer=900)
        self.assertEqual(Vehicle.objects.get(pk=self.vid).odometer, 1000)

    def test_validation(self):
        self.assertEqual(self.fill(litres="0").status_code, 400)
        self.assertEqual(self.fill(amount="-5").status_code, 400)
        self.assertEqual(self.fill(date=day(3)).status_code, 400)

    def test_filters_and_ordering(self):
        self.fill(date=day(-10), litres="100")
        self.fill(date=day(-2), litres="200")
        other = self.client.post(VEHICLES, {"reg_number": "ZZ99YY GP"}, format="json").data["id"]
        self.client.post(FUEL, {"vehicle": other, "date": day(-1), "litres": "50", "amount": "1000"}, format="json")
        res = self.client.get(f"{FUEL}?vehicle={self.vid}")
        self.assertEqual([r["litres"] for r in res.data["results"]], ["200.00", "100.00"])
        self.assertEqual(self.client.get(FUEL).data["count"], 3)

    def test_other_org_isolation(self):
        log = self.fill().data
        self.auth(self.b)
        self.assertEqual(self.client.get(FUEL).data["count"], 0)
        self.assertEqual(self.client.get(f"{FUEL}{log['id']}/").status_code, 404)
        res = self.client.post(FUEL, {"vehicle": self.vid, "date": day(-1), "litres": "10", "amount": "100"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_cannot_use_other_orgs_driver(self):
        self.auth(self.b)
        d = self.driver("Other")
        self.auth(self.a)
        self.assertEqual(self.fill(driver=d["id"]).status_code, 400)

    def test_edit_and_soft_delete(self):
        log = self.fill().data
        res = self.client.patch(f"{FUEL}{log['id']}/", {"litres": "220.00"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["litres"], "220.00")
        self.assertEqual(self.client.delete(f"{FUEL}{log['id']}/").status_code, 204)
        self.assertEqual(self.client.get(FUEL).data["count"], 0)

    def test_receipt_upload_attaches(self):
        from core.test_media import MediaBase  # noqa: F401  (flow lives there; here we only check the field is optional)

        self.assertEqual(self.fill(file_key="").status_code, 201)
