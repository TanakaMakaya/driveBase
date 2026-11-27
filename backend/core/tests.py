from datetime import timedelta

from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import Invitation, Membership, Organization, Plan, Subscription, User

SIGNUP = "/api/auth/signup/"
LOGIN = "/api/auth/login/"
VEHICLES = "/api/vehicles/"


def signup_payload(email="owner@acme.co.za", company="Acme Logistics", **over):
    data = {
        "first_name": "Thandi",
        "last_name": "Nkosi",
        "email": email,
        "company_name": company,
        "password": "Str0ng-pass-123",
        "password_confirm": "Str0ng-pass-123",
        "accept_terms": True,
    }
    data.update(over)
    return data


class Base(APITestCase):
    def setUp(self):
        super().setUp()
        cache.clear()  # reset rate-limit counters between tests

    def signup(self, **kw):
        res = self.client.post(SIGNUP, signup_payload(**kw), format="json")
        self.assertEqual(res.status_code, 201, res.content)
        return res.data

    def auth(self, tokens):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")


class SignupTests(Base):
    def test_signup_creates_user_org_membership_and_trial(self):
        data = self.signup()
        user = User.objects.get(email="owner@acme.co.za")
        membership = Membership.objects.get(user=user)
        self.assertEqual(membership.role, Membership.Role.OWNER)
        self.assertEqual(membership.organization.name, "Acme Logistics")
        sub = membership.organization.subscription
        self.assertEqual(sub.status, Subscription.Status.TRIALING)
        self.assertGreater(sub.trial_ends_at, timezone.now() + timedelta(days=13))
        self.assertIn("access", data)

    def test_password_mismatch_rejected_and_nothing_created(self):
        res = self.client.post(SIGNUP, signup_payload(password_confirm="different"), format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(User.objects.count(), 0)
        self.assertEqual(Organization.objects.count(), 0)

    def test_terms_required(self):
        res = self.client.post(SIGNUP, signup_payload(accept_terms=False), format="json")
        self.assertEqual(res.status_code, 400)

    def test_weak_password_rejected(self):
        res = self.client.post(SIGNUP, signup_payload(password="12345678", password_confirm="12345678"), format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("password", res.data)

    def test_duplicate_email_case_insensitive(self):
        self.signup()
        res = self.client.post(SIGNUP, signup_payload(email="OWNER@acme.co.za"), format="json")
        self.assertEqual(res.status_code, 400)

    def test_login_and_me(self):
        self.signup()
        res = self.client.post(LOGIN, {"email": "owner@acme.co.za", "password": "Str0ng-pass-123"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.auth(res.data)
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data["memberships"][0]["role"], "owner")
        self.assertTrue(me.data["memberships"][0]["subscription"]["plan"]["features"]["exports"])


class TenantIsolationTests(Base):
    def setUp(self):
        super().setUp()
        self.a = self.signup(email="a@a.co.za", company="Org A")
        self.b = self.signup(email="b@b.co.za", company="Org B")

    def create_vehicle(self, tokens, reg):
        self.auth(tokens)
        res = self.client.post(VEHICLES, {"reg_number": reg, "make": "Volvo"}, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        return res.data["id"]

    def test_org_cannot_list_other_orgs_vehicles(self):
        self.create_vehicle(self.a, "ab12cd gp")
        self.create_vehicle(self.b, "XY99ZZ GP")
        self.auth(self.a)
        res = self.client.get(VEHICLES)
        regs = [v["reg_number"] for v in res.data["results"]]
        self.assertEqual(regs, ["AB12CD GP"])

    def test_org_cannot_read_update_or_delete_other_orgs_vehicle(self):
        vid = self.create_vehicle(self.b, "XY99ZZ GP")
        self.auth(self.a)
        self.assertEqual(self.client.get(f"{VEHICLES}{vid}/").status_code, 404)
        self.assertEqual(self.client.patch(f"{VEHICLES}{vid}/", {"make": "Hacked"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"{VEHICLES}{vid}/").status_code, 404)

    def test_cannot_spoof_other_org_via_header(self):
        org_b = Organization.objects.get(name="Org B")
        self.auth(self.a)
        res = self.client.get(VEHICLES, HTTP_X_ORGANIZATION_ID=str(org_b.id))
        self.assertEqual(res.status_code, 403)

    def test_cannot_set_organization_in_payload(self):
        org_b = Organization.objects.get(name="Org B")
        self.auth(self.a)
        res = self.client.post(VEHICLES, {"reg_number": "AA11BB GP", "organization": str(org_b.id)}, format="json")
        self.assertEqual(res.status_code, 201)
        from core.models import Vehicle

        self.assertEqual(Vehicle.objects.get(pk=res.data["id"]).organization.name, "Org A")

    def test_cannot_assign_driver_from_another_org(self):
        b_user = User.objects.get(email="b@b.co.za")
        self.auth(self.a)
        res = self.client.post(VEHICLES, {"reg_number": "AA11BB GP", "assigned_driver": str(b_user.id)}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_same_reg_allowed_in_different_orgs_but_not_twice_in_one(self):
        self.create_vehicle(self.a, "SAME01 GP")
        self.create_vehicle(self.b, "SAME01 GP")
        self.auth(self.a)
        dup = self.client.post(VEHICLES, {"reg_number": "same01 gp"}, format="json")
        self.assertEqual(dup.status_code, 400)

    def test_unauthenticated_blocked(self):
        self.client.credentials()
        self.assertEqual(self.client.get(VEHICLES).status_code, 401)

    def test_soft_delete_hides_vehicle(self):
        vid = self.create_vehicle(self.a, "DEL001 GP")
        self.assertEqual(self.client.delete(f"{VEHICLES}{vid}/").status_code, 204)
        self.assertEqual(self.client.get(f"{VEHICLES}{vid}/").status_code, 404)
        from core.models import Vehicle

        self.assertTrue(Vehicle.objects.filter(pk=vid, is_deleted=True).exists())


class PlanLimitTests(Base):
    def test_vehicle_limit_enforced(self):
        tokens = self.signup()
        org = Organization.objects.get()
        starter = Plan.objects.get(code="starter")
        org.subscription.plan = starter
        org.subscription.save()
        self.auth(tokens)
        for i in range(starter.max_vehicles):
            self.assertEqual(self.client.post(VEHICLES, {"reg_number": f"V{i} GP"}, format="json").status_code, 201)
        res = self.client.post(VEHICLES, {"reg_number": "OVER GP"}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_expired_trial_blocks_creation(self):
        tokens = self.signup()
        sub = Organization.objects.get().subscription
        sub.trial_ends_at = timezone.now() - timedelta(days=1)
        sub.save()
        self.auth(tokens)
        self.assertEqual(self.client.post(VEHICLES, {"reg_number": "LATE GP"}, format="json").status_code, 403)
        # but reading existing data still works
        self.assertEqual(self.client.get(VEHICLES).status_code, 200)

    def test_has_feature_follows_plan_and_status(self):
        self.signup()
        sub = Organization.objects.get().subscription
        self.assertTrue(sub.has_feature("exports"))
        sub.plan = Plan.objects.get(code="starter")
        self.assertFalse(sub.has_feature("exports"))
        sub.plan = Plan.objects.get(code="pro")
        sub.status = Subscription.Status.CANCELLED
        self.assertFalse(sub.has_feature("exports"))


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class InvitationAndRoleTests(Base):
    def setUp(self):
        super().setUp()
        self.owner = self.signup()
        self.org = Organization.objects.get()

    def invite(self, email="driver@acme.co.za", role="driver"):
        self.auth(self.owner)
        res = self.client.post("/api/auth/invitations/", {"email": email, "role": role}, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        return Invitation.objects.get(email=email)

    def accept(self, invite, **extra):
        self.client.credentials()
        payload = {"token": str(invite.token), "first_name": "Sipho", "password": "Another-Str0ng-1", **extra}
        return self.client.post("/api/auth/invitations/accept/", payload, format="json")

    def test_invite_accept_creates_driver_membership(self):
        invite = self.invite()
        self.assertEqual(len(mail.outbox), 1)
        res = self.accept(invite)
        self.assertEqual(res.status_code, 201, res.content)
        m = Membership.objects.get(user__email="driver@acme.co.za")
        self.assertEqual(m.role, "driver")
        self.assertEqual(m.organization, self.org)

    def test_invite_cannot_be_reused_or_expired(self):
        invite = self.invite()
        self.assertEqual(self.accept(invite).status_code, 201)
        self.assertEqual(self.accept(invite).status_code, 400)
        invite2 = self.invite("late@acme.co.za")
        invite2.expires_at = timezone.now() - timedelta(minutes=1)
        invite2.save()
        self.assertEqual(self.accept(invite2).status_code, 400)

    def test_cannot_invite_owner(self):
        self.auth(self.owner)
        res = self.client.post("/api/auth/invitations/", {"email": "x@x.co.za", "role": "owner"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_driver_cannot_invite_or_create_vehicles(self):
        driver = self.accept(self.invite()).data
        self.auth(driver)
        self.assertEqual(
            self.client.post("/api/auth/invitations/", {"email": "y@y.co.za", "role": "driver"}, format="json").status_code,
            403,
        )
        self.assertEqual(self.client.post(VEHICLES, {"reg_number": "NOPE GP"}, format="json").status_code, 403)

    def test_driver_only_sees_assigned_truck(self):
        driver = self.accept(self.invite()).data
        driver_id = driver["user"]["id"]
        self.auth(self.owner)
        mine = self.client.post(VEHICLES, {"reg_number": "MINE GP", "assigned_driver": driver_id}, format="json")
        self.client.post(VEHICLES, {"reg_number": "OTHER GP"}, format="json")
        self.assertEqual(mine.status_code, 201)
        self.auth(driver)
        regs = [v["reg_number"] for v in self.client.get(VEHICLES).data["results"]]
        self.assertEqual(regs, ["MINE GP"])
