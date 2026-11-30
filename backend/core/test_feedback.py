from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import Membership, Organization, User
from core.models import Feedback


@override_settings(FEEDBACK_TO_EMAIL="owner@drivebase.test", EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class FeedbackTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Acme")
        self.user = User.objects.create_user("u@x.com", "pw-12345-xyz", first_name="Tan", last_name="Ak")
        Membership.objects.create(user=self.user, organization=self.org, role="driver")
        self.c = APIClient()
        self.c.force_authenticate(self.user)

    def test_saves_and_emails(self):
        r = self.c.post("/api/feedback/", {"category": "idea", "message": "Add tyre tracking", "page": "/vehicles"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Feedback.objects.count(), 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("Add tyre tracking", mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].to, ["owner@drivebase.test"])

    def test_short_message_rejected(self):
        r = self.c.post("/api/feedback/", {"message": "hi"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_requires_login(self):
        r = APIClient().post("/api/feedback/", {"message": "hello there"}, format="json")
        self.assertEqual(r.status_code, 401)

    @override_settings(EMAIL_BACKEND="nonexistent.Backend")
    def test_email_failure_still_saved(self):
        r = self.c.post("/api/feedback/", {"message": "still saved please"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Feedback.objects.count(), 1)
