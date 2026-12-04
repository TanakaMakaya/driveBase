from core.models import Driver, Trip, Vehicle
from core.test_fleet import FUEL, VEHICLES, FleetBase, day

TRIPS = "/api/trips/"


class TripTests(FleetBase):
    def trip(self, **kw):
        data = {
            "vehicle": self.vid, "date": day(-1), "origin": "Harare", "destination": "Mutare",
            "cargo": "Maize", "tonnage": "28.5", "odometer_start": 1000, **kw,
        }
        return self.client.post(TRIPS, data, format="json")

    def test_log_trip_starts_on_the_road(self):
        res = self.trip(reference="WB-1042", customer="GrainCo")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(res.data["status"], "on_the_road")
        self.assertIsNone(res.data["distance"])
        self.assertEqual(res.data["vehicle_reg"], "AA11BB GP")
        self.assertEqual(res.data["tonnage"], "28.50")
        self.assertEqual(res.data["reference"], "WB-1042")

    def test_completing_sets_distance_end_date_and_moves_odometer(self):
        tid = self.trip().data["id"]
        res = self.client.patch(f"{TRIPS}{tid}/", {"odometer_end": 1260}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data["status"], "completed")
        self.assertEqual(res.data["distance"], 260)
        self.assertEqual(res.data["end_date"], day(0))
        self.assertEqual(Vehicle.objects.get(pk=self.vid).odometer, 1260)

    def test_log_finished_trip_in_one_go(self):
        res = self.trip(odometer_end=1400)
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual((res.data["status"], res.data["distance"]), ("completed", 400))

    def test_reopening_clears_end_date(self):
        tid = self.trip(odometer_end=1100).data["id"]
        res = self.client.patch(f"{TRIPS}{tid}/", {"odometer_end": None}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual((res.data["status"], res.data["end_date"]), ("on_the_road", None))

    def test_validation(self):
        self.assertEqual(self.trip(origin="  ").status_code, 400)
        self.assertEqual(self.trip(destination="").status_code, 400)
        self.assertEqual(self.trip(tonnage="-1").status_code, 400)
        self.assertEqual(self.trip(date=day(2)).status_code, 400)
        self.assertEqual(self.trip(odometer_end=900).status_code, 400)  # below the start
        self.assertEqual(self.trip(odometer_end=1100, end_date=day(-5)).status_code, 400)  # before it started
        no_start = self.client.post(TRIPS, {"vehicle": self.vid, "date": day(-1), "origin": "A", "destination": "B"}, format="json")
        self.assertEqual(no_start.status_code, 400)

    def test_tonnage_and_cargo_are_optional(self):
        res = self.client.post(
            TRIPS, {"vehicle": self.vid, "date": day(-1), "origin": "A", "destination": "B", "odometer_start": 1000}, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertIsNone(res.data["tonnage"])

    def test_driver_defaults_to_trucks_driver_but_can_be_overridden(self):
        d1, d2 = self.driver("Sipho"), self.driver("Thabo")
        self.client.patch(f"{VEHICLES}{self.vid}/", {"driver": d1["id"]}, format="json")
        self.assertEqual(self.trip().data["driver_name"], "Sipho")
        self.assertEqual(self.trip(driver=d2["id"]).data["driver_name"], "Thabo")

    def test_filters(self):
        other = self.client.post(VEHICLES, {"reg_number": "ZZ99YY GP"}, format="json").data["id"]
        self.trip()
        self.trip(odometer_end=1300)
        self.trip(vehicle=other, odometer_start=5)
        self.assertEqual(self.client.get(TRIPS).data["count"], 3)
        self.assertEqual(self.client.get(f"{TRIPS}?vehicle={self.vid}").data["count"], 2)
        self.assertEqual(self.client.get(f"{TRIPS}?status=on_the_road").data["count"], 2)
        self.assertEqual(self.client.get(f"{TRIPS}?status=completed").data["count"], 1)

    def test_other_org_isolation(self):
        t = self.trip().data
        self.auth(self.b)
        self.assertEqual(self.client.get(TRIPS).data["count"], 0)
        self.assertEqual(self.client.get(f"{TRIPS}{t['id']}/").status_code, 404)
        res = self.client.post(
            TRIPS, {"vehicle": self.vid, "date": day(-1), "origin": "A", "destination": "B", "odometer_start": 1}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_delete_is_soft_and_hides_trip(self):
        tid = self.trip().data["id"]
        self.assertEqual(self.client.delete(f"{TRIPS}{tid}/").status_code, 204)
        self.assertEqual(self.client.get(TRIPS).data["count"], 0)
        self.assertTrue(Trip.objects.get(pk=tid).is_deleted)

    def test_deleting_a_driver_keeps_their_name_on_past_trips(self):
        d = self.driver()
        tid = self.trip(driver=d["id"]).data["id"]
        self.client.delete(f"/api/drivers/{d['id']}/")  # soft delete: the logbook keeps its history
        self.assertEqual(self.client.get(f"{TRIPS}{tid}/").data["driver_name"], "Sipho Mokoena")
        self.assertTrue(Driver.objects.get(pk=d["id"]).is_deleted)
