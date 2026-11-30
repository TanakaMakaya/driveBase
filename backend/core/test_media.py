import shutil
import tempfile
from decimal import Decimal

from django.test import override_settings

from accounts.models import Invitation, Organization
from core import storage
from core.models import Attachment, ServiceRecord, Vehicle, VehiclePhoto
from core.tests import Base

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
PDF = b"%PDF-1.4 " + b"0" * 64
TMP_MEDIA = tempfile.mkdtemp(prefix="drivebase-test-media-")


@override_settings(MEDIA_ROOT=TMP_MEDIA, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class MediaBase(Base):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP_MEDIA, ignore_errors=True)

    def upload(self, tokens, purpose="attachments", content_type="application/pdf", data=PDF):
        """The real two-step flow: presign, then PUT the bytes."""
        self.auth(tokens)
        res = self.client.post(
            "/api/uploads/presign/",
            {"purpose": purpose, "content_type": content_type, "size": len(data)},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.content)
        up = res.data["upload"]
        path = up["url"].split("testserver", 1)[1]
        put = self.client.put(path, data=data, content_type=content_type)
        self.assertEqual(put.status_code, 200, put.content)
        return res.data["file_key"]

    def make_vehicle(self, tokens, reg="TRK001 GP", **extra):
        self.auth(tokens)
        res = self.client.post("/api/vehicles/", {"reg_number": reg, **extra}, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        return res.data["id"]

    def add_driver(self, owner, email="driver@acme.co.za"):
        self.auth(owner)
        self.client.post("/api/auth/invitations/", {"email": email, "role": "driver"}, format="json")
        invite = Invitation.objects.get(email=email)
        self.client.credentials()
        res = self.client.post(
            "/api/auth/invitations/accept/",
            {"token": str(invite.token), "first_name": "Sipho", "password": "Another-Str0ng-1"},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.content)
        return res.data


class PresignTests(MediaBase):
    def test_rejects_disallowed_type_and_oversize(self):
        tokens = self.signup()
        self.auth(tokens)
        bad_type = self.client.post(
            "/api/uploads/presign/", {"purpose": "vehicle-photos", "content_type": "application/pdf", "size": 10}, format="json"
        )
        self.assertEqual(bad_type.status_code, 400)
        exe = self.client.post(
            "/api/uploads/presign/", {"purpose": "attachments", "content_type": "application/x-msdownload", "size": 10}, format="json"
        )
        self.assertEqual(exe.status_code, 400)
        big = self.client.post(
            "/api/uploads/presign/",
            {"purpose": "attachments", "content_type": "application/pdf", "size": 50 * 1024 * 1024},
            format="json",
        )
        self.assertEqual(big.status_code, 400)

    def test_presign_requires_login(self):
        res = self.client.post("/api/uploads/presign/", {"purpose": "attachments", "content_type": "application/pdf", "size": 5}, format="json")
        self.assertEqual(res.status_code, 401)

    def test_server_chooses_key_inside_org_prefix(self):
        tokens = self.signup()
        key = self.upload(tokens)
        org = Organization.objects.get()
        self.assertTrue(key.startswith(f"org/{org.id}/attachments/"))
        self.assertTrue(key.endswith(".pdf"))

    @override_settings(R2_ACCOUNT_ID="acct123", R2_ACCESS_KEY_ID="AKIAFAKE", R2_SECRET_ACCESS_KEY="secret", R2_BUCKET="drivebase")
    def test_r2_mode_returns_signed_r2_url(self):
        tokens = self.signup()
        self.auth(tokens)
        res = self.client.post(
            "/api/uploads/presign/", {"purpose": "attachments", "content_type": "application/pdf", "size": 10}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        url = res.data["upload"]["url"]
        self.assertIn("acct123.r2.cloudflarestorage.com", url)
        self.assertIn("X-Amz-Signature", url)
        self.assertIn(res.data["file_key"], url)
        # local upload endpoint must be unavailable when R2 is on
        put = self.client.put(f"/api/uploads/local/{res.data['file_key']}", data=PDF, content_type="application/pdf")
        self.assertEqual(put.status_code, 404)


class VehiclePhotoTests(MediaBase):
    def test_photo_flow_first_is_primary_and_shows_on_vehicle(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens)
        k1 = self.upload(tokens, "vehicle-photos", "image/png", PNG)
        k2 = self.upload(tokens, "vehicle-photos", "image/png", PNG)
        self.auth(tokens)
        p1 = self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": k1, "caption": "Front"}, format="json")
        self.assertEqual(p1.status_code, 201, p1.content)
        self.assertTrue(p1.data["is_primary"])
        self.assertIn("url", p1.data)
        self.assertNotIn("file_key", p1.data)
        p2 = self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": k2, "is_primary": True}, format="json")
        self.assertTrue(p2.data["is_primary"])
        self.assertEqual(VehiclePhoto.objects.filter(vehicle_id=vid, is_primary=True).count(), 1)
        v = self.client.get(f"/api/vehicles/{vid}/")
        self.assertTrue(v.data["primary_photo_url"].endswith(".png"))
        self.assertEqual(self.client.get(f"/api/vehicle-photos/?vehicle={vid}").data["count"], 2)

    def test_deleting_primary_promotes_next_and_removes_file(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens)
        k1 = self.upload(tokens, "vehicle-photos", "image/png", PNG)
        k2 = self.upload(tokens, "vehicle-photos", "image/png", PNG)
        self.auth(tokens)
        a = self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": k1}, format="json").data
        self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": k2}, format="json")
        self.assertEqual(self.client.delete(f"/api/vehicle-photos/{a['id']}/").status_code, 204)
        self.assertIsNone(storage.stat(k1))
        self.assertTrue(VehiclePhoto.objects.get(vehicle_id=vid).is_primary)

    def test_pdf_not_accepted_as_vehicle_photo(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens)
        pdf_key = self.upload(tokens, "attachments", "application/pdf", PDF)
        self.auth(tokens)
        res = self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": pdf_key}, format="json")
        self.assertEqual(res.status_code, 400)


class FileKeySecurityTests(MediaBase):
    def setUp(self):
        super().setUp()
        self.a = self.signup(email="a@a.co.za", company="Org A")
        self.b = self.signup(email="b@b.co.za", company="Org B")

    def test_cannot_use_other_orgs_file_key(self):
        b_key = self.upload(self.b, "vehicle-photos", "image/png", PNG)
        vid = self.make_vehicle(self.a, "AAA111 GP")
        self.auth(self.a)
        res = self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": b_key}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_cannot_upload_into_other_orgs_path(self):
        b_key = self.upload(self.b, "vehicle-photos", "image/png", PNG)
        self.auth(self.a)
        res = self.client.put(f"/api/uploads/local/{b_key}", data=PNG, content_type="image/png")
        self.assertEqual(res.status_code, 403)

    def test_path_traversal_and_unuploaded_keys_rejected(self):
        org = Organization.objects.get(name="Org A")
        vid = self.make_vehicle(self.a, "AAA111 GP")
        self.auth(self.a)
        for key in [
            f"org/{org.id}/../{org.id}/x.png",
            f"org/{org.id}/vehicle-photos/never-uploaded.png",
            "../../etc/passwd",
            "",
        ]:
            res = self.client.post("/api/vehicle-photos/", {"vehicle": vid, "file_key": key}, format="json")
            self.assertEqual(res.status_code, 400, key)

    def test_cannot_attach_to_other_orgs_service_record(self):
        vid_b = self.make_vehicle(self.b, "BBB222 GP")
        self.auth(self.b)
        rec = self.client.post("/api/service-records/", {"vehicle": vid_b, "date": "2026-11-01"}, format="json").data
        key = self.upload(self.a, "attachments", "application/pdf", PDF)
        self.auth(self.a)
        res = self.client.post("/api/attachments/", {"service_record": rec["id"], "file_key": key, "kind": "receipt"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_cannot_see_other_orgs_service_records_or_attachments(self):
        vid_b = self.make_vehicle(self.b, "BBB222 GP")
        self.auth(self.b)
        rec = self.client.post("/api/service-records/", {"vehicle": vid_b, "date": "2026-11-01"}, format="json").data
        key = self.upload(self.b, "attachments", "application/pdf", PDF)
        self.auth(self.b)
        att = self.client.post("/api/attachments/", {"service_record": rec["id"], "file_key": key}, format="json").data
        self.auth(self.a)
        self.assertEqual(self.client.get("/api/service-records/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/service-records/{rec['id']}/").status_code, 404)
        self.assertEqual(self.client.get("/api/attachments/").data["count"], 0)
        self.assertEqual(self.client.delete(f"/api/attachments/{att['id']}/").status_code, 404)


class ServiceRecordTests(MediaBase):
    def test_costs_total_and_receipts(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens)
        self.auth(tokens)
        res = self.client.post(
            "/api/service-records/",
            {
                "vehicle": vid, "date": "2026-11-20", "odometer": 152300, "service_type": "brakes",
                "description": "Front pads and discs", "supplier": "Brake City",
                "parts_cost": "1850.50", "labour_cost": "650.00",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(Decimal(res.data["total_cost"]), Decimal("2500.50"))
        rec_id = res.data["id"]
        parts = self.upload(tokens, "attachments", "image/png", PNG)
        labour = self.upload(tokens, "attachments", "application/pdf", PDF)
        self.auth(tokens)
        self.assertEqual(self.client.post("/api/attachments/", {"service_record": rec_id, "file_key": parts, "kind": "receipt"}, format="json").status_code, 201)
        self.assertEqual(self.client.post("/api/attachments/", {"service_record": rec_id, "file_key": labour, "kind": "invoice"}, format="json").status_code, 201)
        detail = self.client.get(f"/api/service-records/{rec_id}/")
        self.assertEqual({a["kind"] for a in detail.data["attachments"]}, {"receipt", "invoice"})
        self.assertTrue(all(a["url"] for a in detail.data["attachments"]))

    def test_service_odometer_updates_vehicle_but_never_lowers_it(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens, odometer=1000)
        self.auth(tokens)
        self.client.post("/api/service-records/", {"vehicle": vid, "date": "2026-11-01", "odometer": 5000}, format="json")
        self.assertEqual(Vehicle.objects.get(pk=vid).odometer, 5000)
        self.client.post("/api/service-records/", {"vehicle": vid, "date": "2026-11-02", "odometer": 3000}, format="json")
        self.assertEqual(Vehicle.objects.get(pk=vid).odometer, 5000)

    def test_negative_costs_rejected_and_defaults_to_zero(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens)
        self.auth(tokens)
        bad = self.client.post("/api/service-records/", {"vehicle": vid, "date": "2026-11-01", "parts_cost": "-5"}, format="json")
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post("/api/service-records/", {"vehicle": vid, "date": "2026-11-01"}, format="json")
        self.assertEqual(Decimal(ok.data["total_cost"]), Decimal("0"))

    def test_filter_by_year_and_vehicle(self):
        tokens = self.signup()
        v1 = self.make_vehicle(tokens, "AAA001 GP")
        v2 = self.make_vehicle(tokens, "BBB002 GP")
        self.auth(tokens)
        for vid, d in [(v1, "2025-06-01"), (v1, "2026-03-01"), (v2, "2026-04-01")]:
            self.client.post("/api/service-records/", {"vehicle": vid, "date": d}, format="json")
        self.assertEqual(self.client.get("/api/service-records/?year=2026").data["count"], 2)
        self.assertEqual(self.client.get(f"/api/service-records/?year=2026&vehicle={v1}").data["count"], 1)

    def test_deleting_attachment_removes_file(self):
        tokens = self.signup()
        vid = self.make_vehicle(tokens)
        self.auth(tokens)
        rec = self.client.post("/api/service-records/", {"vehicle": vid, "date": "2026-11-01"}, format="json").data
        key = self.upload(tokens, "attachments", "application/pdf", PDF)
        self.auth(tokens)
        att = self.client.post("/api/attachments/", {"service_record": rec["id"], "file_key": key}, format="json").data
        self.assertEqual(self.client.delete(f"/api/attachments/{att['id']}/").status_code, 204)
        self.assertIsNone(storage.stat(key))
        self.assertFalse(Attachment.objects.exists())


class DriverRuleTests(MediaBase):
    def setUp(self):
        super().setUp()
        self.owner = self.signup()
        self.driver = self.add_driver(self.owner)
        self.mine = self.make_vehicle(self.owner, "MINE01 GP", assigned_driver=self.driver["user"]["id"])
        self.other = self.make_vehicle(self.owner, "OTHER1 GP")

    def test_driver_logs_service_and_receipt_for_own_truck(self):
        self.auth(self.driver)
        rec = self.client.post("/api/service-records/", {"vehicle": self.mine, "date": "2026-11-25", "parts_cost": "300"}, format="json")
        self.assertEqual(rec.status_code, 201, rec.content)
        key = self.upload(self.driver, "attachments", "image/png", PNG)
        self.auth(self.driver)
        att = self.client.post("/api/attachments/", {"service_record": rec.data["id"], "file_key": key}, format="json")
        self.assertEqual(att.status_code, 201, att.content)

    def test_driver_cannot_log_for_other_truck_or_see_others(self):
        self.auth(self.owner)
        other_rec = self.client.post("/api/service-records/", {"vehicle": self.other, "date": "2026-11-01"}, format="json").data
        self.auth(self.driver)
        res = self.client.post("/api/service-records/", {"vehicle": self.other, "date": "2026-11-25"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.client.get("/api/service-records/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/service-records/{other_rec['id']}/").status_code, 404)

    def test_driver_cannot_edit_or_delete_records_or_manage_photos(self):
        self.auth(self.driver)
        rec = self.client.post("/api/service-records/", {"vehicle": self.mine, "date": "2026-11-25"}, format="json").data
        self.assertEqual(self.client.patch(f"/api/service-records/{rec['id']}/", {"notes": "x"}, format="json").status_code, 403)
        self.assertEqual(self.client.delete(f"/api/service-records/{rec['id']}/").status_code, 403)
        key = self.upload(self.driver, "vehicle-photos", "image/png", PNG)
        self.auth(self.driver)
        self.assertEqual(self.client.post("/api/vehicle-photos/", {"vehicle": self.mine, "file_key": key}, format="json").status_code, 403)

    def test_manager_can_edit_and_soft_delete_records(self):
        self.auth(self.driver)
        rec = self.client.post("/api/service-records/", {"vehicle": self.mine, "date": "2026-11-25"}, format="json").data
        self.auth(self.owner)
        self.assertEqual(self.client.patch(f"/api/service-records/{rec['id']}/", {"labour_cost": "200"}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/service-records/{rec['id']}/").status_code, 204)
        self.assertTrue(ServiceRecord.objects.get(pk=rec["id"]).is_deleted)
