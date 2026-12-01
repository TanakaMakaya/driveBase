import json
from unittest import mock

from django.core import mail
from django.core.cache import cache
from django.core.mail import EmailMultiAlternatives
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts import auth_extras
from accounts.models import Membership, Organization, User


def uid_token_from_mail():
    body = mail.outbox[-1].body
    link = next(w for w in body.split() if "reset-password?" in w)
    qs = dict(p.split("=") for p in link.split("?")[1].split("&"))
    return qs["uid"], qs["token"]


class PasswordResetTests(TestCase):
    def setUp(self):
        cache.clear()  # throttle counters live in the cache
        self.client = APIClient()
        self.user = User.objects.create_user("a@x.com", "old-pass-12345", first_name="Ann")

    def request(self, email):
        return self.client.post("/api/auth/password-reset/", {"email": email}, format="json")

    def confirm(self, uid, token, pw="brand-new-pass-77", pw2=None):
        return self.client.post(
            "/api/auth/password-reset/confirm/",
            {"uid": uid, "token": token, "password": pw, "password_confirm": pw2 or pw}, format="json")

    def test_known_and_unknown_email_look_identical(self):
        known = self.request("a@x.com")
        unknown = self.request("nobody@x.com")
        self.assertEqual((known.status_code, known.data), (unknown.status_code, unknown.data))
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["a@x.com"])

    def test_email_is_case_insensitive(self):
        self.request("A@X.com")
        self.assertEqual(len(mail.outbox), 1)

    def test_full_reset_flow(self):
        self.request("a@x.com")
        uid, token = uid_token_from_mail()
        r = self.confirm(uid, token)
        self.assertEqual(r.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("brand-new-pass-77"))
        login = self.client.post("/api/auth/login/", {"email": "a@x.com", "password": "brand-new-pass-77"}, format="json")
        self.assertEqual(login.status_code, 200)

    def test_token_is_single_use(self):
        self.request("a@x.com")
        uid, token = uid_token_from_mail()
        self.assertEqual(self.confirm(uid, token).status_code, 200)
        self.assertEqual(self.confirm(uid, token, pw="another-pass-9988").status_code, 400)

    def test_bad_token_and_bad_uid(self):
        self.request("a@x.com")
        uid, _ = uid_token_from_mail()
        self.assertEqual(self.confirm(uid, "nope-nope").status_code, 400)
        self.assertEqual(self.confirm("!!!", "x").status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("old-pass-12345"))

    def test_weak_or_mismatched_password_rejected(self):
        self.request("a@x.com")
        uid, token = uid_token_from_mail()
        self.assertEqual(self.confirm(uid, token, pw="12345678").status_code, 400)
        self.assertEqual(self.confirm(uid, token, pw="brand-new-pass-77", pw2="different-one-1").status_code, 400)
        self.assertEqual(self.confirm(uid, token).status_code, 200)

    def test_inactive_user_gets_no_email(self):
        self.user.is_active = False
        self.user.save()
        self.request("a@x.com")
        self.assertEqual(len(mail.outbox), 0)

    @override_settings(PASSWORD_RESET_TIMEOUT=-1)
    def test_expired_token(self):
        self.request("a@x.com")
        uid, token = uid_token_from_mail()
        self.assertEqual(self.confirm(uid, token).status_code, 400)


@override_settings(GOOGLE_CLIENT_ID="cid.apps.googleusercontent.com")
class GoogleSignInTests(TestCase):
    URL = "/api/auth/google/"
    INFO = {
        "aud": "cid.apps.googleusercontent.com", "iss": "https://accounts.google.com",
        "email": "New.User@Gmail.com", "email_verified": "true",
        "given_name": "New", "family_name": "User",
    }

    def setUp(self):
        from accounts.models import Plan
        cache.clear()
        Plan.objects.get_or_create(code="fleet", defaults={"name": "Fleet", "features": {}})
        self.client = APIClient()

    def post(self, **data):
        return self.client.post(self.URL, {"credential": "tok", **data}, format="json")

    def patch_verify(self, info=None):
        return mock.patch("accounts.auth_extras.verify_google_credential", return_value=info or self.INFO)

    def test_new_user_is_asked_for_company(self):
        with self.patch_verify():
            r = self.post()
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data["needs_company"])
        self.assertEqual(r.data["email"], "new.user@gmail.com")
        self.assertFalse(User.objects.filter(email="new.user@gmail.com").exists())

    def test_new_user_created_with_company(self):
        with self.patch_verify():
            r = self.post(company_name="  Haulco ", accept_terms=True)
        self.assertEqual(r.status_code, 201)
        u = User.objects.get(email="new.user@gmail.com")
        self.assertTrue(u.email_verified)
        self.assertFalse(u.has_usable_password())
        m = Membership.objects.get(user=u)
        self.assertEqual((m.role, m.organization.name), ("owner", "Haulco"))
        self.assertEqual(m.organization.subscription.status, "trialing")
        self.assertIn("access", r.data)

    def test_terms_required_to_create(self):
        with self.patch_verify():
            r = self.post(company_name="Haulco")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(User.objects.count(), 0)

    def test_existing_user_just_logs_in(self):
        u = User.objects.create_user("new.user@gmail.com", "pw-12345-xyz")
        org = Organization.objects.create(name="Old")
        Membership.objects.create(user=u, organization=org, role="owner")
        with self.patch_verify():
            r = self.post()
        self.assertEqual(r.status_code, 200)
        self.assertIn("access", r.data)
        u.refresh_from_db()
        self.assertTrue(u.email_verified)
        self.assertTrue(u.check_password("pw-12345-xyz"))  # password kept
        self.assertEqual(User.objects.count(), 1)

    def test_not_configured(self):
        with override_settings(GOOGLE_CLIENT_ID=""):
            self.assertEqual(self.post().status_code, 503)

    def test_bad_token_rejected(self):
        with mock.patch("accounts.auth_extras.verify_google_credential", side_effect=auth_extras.GoogleTokenError("no")):
            self.assertEqual(self.post().status_code, 400)

    def test_verify_checks_audience_issuer_and_verified_email(self):
        def fake(info):
            resp = mock.MagicMock()
            resp.__enter__.return_value.read.return_value = json.dumps(info).encode()
            return mock.patch("urllib.request.urlopen", return_value=resp)

        with fake(self.INFO):
            self.assertEqual(auth_extras.verify_google_credential("t")["aud"], self.INFO["aud"])
        for bad in ({"aud": "other"}, {"iss": "evil.com"}, {"email_verified": "false"}):
            with fake({**self.INFO, **bad}), self.assertRaises(auth_extras.GoogleTokenError):
                auth_extras.verify_google_credential("t")
        with mock.patch("urllib.request.urlopen", side_effect=OSError("down")), self.assertRaises(auth_extras.GoogleTokenError):
            auth_extras.verify_google_credential("t")


@override_settings(RESEND_API_KEY="re_test", DEFAULT_FROM_EMAIL="DriveBase <onboarding@resend.dev>")
class ResendBackendTests(TestCase):
    def send(self, fail_silently=False):
        from core.email_backend import ResendEmailBackend
        msg = EmailMultiAlternatives("Hi", "plain", None, ["to@x.com"])
        msg.attach_alternative("<b>html</b>", "text/html")
        return ResendEmailBackend(fail_silently=fail_silently).send_messages([msg])

    def test_posts_json_to_resend(self):
        with mock.patch("urllib.request.urlopen") as op:
            self.assertEqual(self.send(), 1)
        req = op.call_args[0][0]
        self.assertEqual(req.full_url, "https://api.resend.com/emails")
        self.assertEqual(req.get_header("Authorization"), "Bearer re_test")
        body = json.loads(req.data)
        self.assertEqual(body["to"], ["to@x.com"])
        self.assertEqual(body["html"], "<b>html</b>")
        self.assertEqual(body["from"], "DriveBase <onboarding@resend.dev>")

    def test_failure_is_swallowed_when_silent_and_raised_otherwise(self):
        with mock.patch("urllib.request.urlopen", side_effect=OSError("down")):
            self.assertEqual(self.send(fail_silently=True), 0)
            with self.assertRaises(OSError):
                self.send()

    @override_settings(RESEND_API_KEY="")
    def test_missing_key(self):
        self.assertEqual(self.send(fail_silently=True), 0)
        with self.assertRaises(ValueError):
            self.send()
