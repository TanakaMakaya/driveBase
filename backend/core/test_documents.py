from datetime import timedelta

from django.utils import timezone

from accounts.models import Invitation, Membership
from core.models import VehicleDocument
from core.tests import Base

DOCS = "/api/documents/"
NOTIFS = "/api/notifications/"


def day(offset):
    return str(timezone.localdate() + timedelta(days=offset))


class DocumentTests(Base):
    def setUp(self):
        super().setUp()
        self.a = self.signup(email="a@a.co.za", company="Org A")
        self.b = self.signup(email="b@b.co.za", company="Org B")
        self.auth(self.a)
        self.vid = self.client.post("/api/vehicles/", {"reg_number": "AA11BB GP"}, format="json").data["id"]

    def add(self, doc_type="licence_disc", offset=100, vehicle=None, **extra):
        return self.client.post(
            DOCS,
            {"vehicle": vehicle or self.vid, "doc_type": doc_type, "expiry_date": day(offset), **extra},
            format="json",
        )

    def test_status_and_days_left(self):
        for offset, status in [(-16, "overdue"), (5, "soon"), (30, "soon"), (31, "valid")]:
            VehicleDocument.objects.all().delete()
            res = self.add(offset=offset)
            self.assertEqual(res.status_code, 201, res.content)
            self.assertEqual(res.data["status"], status)
            self.assertEqual(res.data["days_left"], offset)

    def test_one_document_per_type_per_vehicle(self):
        self.assertEqual(self.add().status_code, 201)
        dup = self.add()
        self.assertEqual(dup.status_code, 400)
        self.assertIn("doc_type", dup.data)
        self.assertEqual(self.add("insurance").status_code, 201)

    def test_renew_by_updating_expiry(self):
        doc = self.add(offset=-5).data
        res = self.client.patch(f"{DOCS}{doc['id']}/", {"expiry_date": day(365)}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["status"], "valid")

    def test_expiring_filter_includes_overdue(self):
        self.add("licence_disc", -3)
        self.add("insurance", 10)
        self.add("roadworthy", 200)
        res = self.client.get(DOCS + "?expiring=30")
        self.assertEqual({d["doc_type"] for d in res.data["results"]}, {"licence_disc", "insurance"})

    def test_notifications_sorted_and_scoped(self):
        self.add("insurance", 10)
        self.add("licence_disc", -16)
        self.add("roadworthy", 200)
        res = self.client.get(NOTIFS)
        self.assertEqual(res.data["count"], 2)
        first = res.data["results"][0]
        self.assertEqual(first["level"], "overdue")
        self.assertEqual(first["title"], "Licence disc expired")
        self.assertEqual(first["vehicle_reg"], "AA11BB GP")
        self.auth(self.b)
        self.assertEqual(self.client.get(NOTIFS).data["count"], 0)

    def test_other_org_cannot_see_or_use_documents(self):
        doc = self.add().data
        self.auth(self.b)
        self.assertEqual(self.client.get(f"{DOCS}{doc['id']}/").status_code, 404)
        self.assertEqual(self.client.get(DOCS).data["count"], 0)
        res = self.client.post(
            DOCS, {"vehicle": self.vid, "doc_type": "insurance", "expiry_date": day(50)}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_driver_reads_own_truck_only_and_cannot_write(self):
        other = self.client.post("/api/vehicles/", {"reg_number": "ZZ99YY GP"}, format="json").data["id"]
        mine = self.add("insurance", 5).data
        self.add("insurance", 5, vehicle=other)
        driver = self.signup(email="d@d.co.za", company="Driver Co")
        from accounts.models import Organization, User

        org_a = Organization.objects.get(name="Org A")
        user = User.objects.get(email="d@d.co.za")
        Membership.objects.filter(user=user).delete()
        Membership.objects.create(user=user, organization=org_a, role=Membership.Role.DRIVER)
        from core.models import Vehicle

        Vehicle.objects.filter(pk=self.vid).update(assigned_driver=user)
        self.auth(driver)
        res = self.client.get(DOCS)
        self.assertEqual([d["id"] for d in res.data["results"]], [mine["id"]])
        self.assertEqual(self.client.get(NOTIFS).data["count"], 1)
        self.assertEqual(self.add("roadworthy").status_code, 403)

    def test_soft_delete_hides_document(self):
        doc = self.add().data
        self.assertEqual(self.client.delete(f"{DOCS}{doc['id']}/").status_code, 204)
        self.assertEqual(self.client.get(DOCS).data["count"], 0)
        self.assertEqual(self.add().status_code, 201)  # type can be re-added

    # "Other" documents carry a custom name and can repeat with different names.

    def test_other_needs_a_name(self):
        res = self.add("other")
        self.assertEqual(res.status_code, 400)
        self.assertIn("name", res.data)

    def test_several_others_with_different_names(self):
        a = self.add("other", name="Fire extinguisher")
        b = self.add("other", name="Tracker subscription")
        self.assertEqual((a.status_code, b.status_code), (201, 201), (a.content, b.content))
        self.assertEqual(a.data["doc_type_label"], "Fire extinguisher")

    def test_same_other_name_rejected_ignoring_case_and_spaces(self):
        self.assertEqual(self.add("other", name="Fire extinguisher").status_code, 201)
        dup = self.add("other", name="  fire   EXTINGUISHER ")
        self.assertEqual(dup.status_code, 400)
        self.assertIn("name", dup.data)

    def test_standard_types_ignore_a_name(self):
        res = self.add("insurance", name="Whatever")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["name"], "")
        self.assertEqual(res.data["doc_type_label"], "Insurance")

    def test_other_label_in_notifications(self):
        self.add("other", -2, name="Fire extinguisher")
        res = self.client.get(NOTIFS)
        self.assertEqual(res.data["results"][0]["title"], "Fire extinguisher expired")
