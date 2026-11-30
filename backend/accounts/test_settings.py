from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import Membership, Organization, User


class OrgSettingsTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Acme")
        self.owner = User.objects.create_user("o@x.com", "pw-12345-xyz")
        self.driver = User.objects.create_user("d@x.com", "pw-12345-xyz")
        Membership.objects.create(user=self.owner, organization=self.org, role="owner")
        Membership.objects.create(user=self.driver, organization=self.org, role="driver")

    def client_for(self, user):
        c = APIClient()
        c.force_authenticate(user)
        return c

    def test_defaults(self):
        r = self.client_for(self.owner).get("/api/auth/organization/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["currency"], "ZAR")
        self.assertTrue(r.data["reminders_enabled"])

    def test_owner_can_update(self):
        r = self.client_for(self.owner).patch(
            "/api/auth/organization/", {"name": "Acme Haulage", "currency": "USD", "reminders_enabled": False}, format="json")
        self.assertEqual(r.status_code, 200)
        self.org.refresh_from_db()
        self.assertEqual((self.org.name, self.org.currency, self.org.reminders_enabled), ("Acme Haulage", "USD", False))

    def test_driver_can_read_not_write(self):
        c = self.client_for(self.driver)
        self.assertEqual(c.get("/api/auth/organization/").status_code, 200)
        self.assertEqual(c.patch("/api/auth/organization/", {"name": "Hacked"}, format="json").status_code, 403)

    def test_rejects_bad_currency_and_blank_name(self):
        c = self.client_for(self.owner)
        self.assertEqual(c.patch("/api/auth/organization/", {"currency": "EUR"}, format="json").status_code, 400)
        self.assertEqual(c.patch("/api/auth/organization/", {"name": "  "}, format="json").status_code, 400)

    def test_me_includes_settings(self):
        r = self.client_for(self.owner).get("/api/auth/me/")
        m = r.data["memberships"][0]
        self.assertEqual(m["organization_currency"], "ZAR")
        self.assertTrue(m["reminders_enabled"])

    def test_cannot_touch_other_org(self):
        other = Organization.objects.create(name="Other")
        r = self.client_for(self.owner).patch(
            "/api/auth/organization/", {"name": "x"}, format="json", HTTP_X_ORGANIZATION_ID=str(other.id))
        self.assertEqual(r.status_code, 403)
