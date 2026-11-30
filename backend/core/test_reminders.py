from datetime import timedelta
from io import StringIO

from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone

from accounts.models import Membership, Organization, Subscription, User
from core import reminders
from core.models import ReminderLog, Vehicle, VehicleDocument
from core.tests import Base


def day(offset):
    return timezone.localdate() + timedelta(days=offset)


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class ReminderTests(Base):
    def setUp(self):
        super().setUp()
        self.tokens = self.signup(email="owner@a.co.za", company="Org A")
        self.org = Organization.objects.get(name="Org A")
        self.vehicle = Vehicle.objects.create(organization=self.org, reg_number="AA11BB GP")

    def doc(self, doc_type="licence_disc", offset=5):
        return VehicleDocument.objects.create(
            organization=self.org, vehicle=self.vehicle, doc_type=doc_type, expiry_date=day(offset)
        )

    def run_reminders(self, **kw):
        return reminders.run(out=lambda *_: None, **kw)

    def test_bucket_rules(self):
        cases = {45: None, 31: None, 30: 30, 20: 30, 14: 14, 10: 14, 7: 7, 2: 7, 1: 1, 0: 0,
                 -1: -1, -7: -1, -8: -2, -15: -3}
        for days, expected in cases.items():
            self.assertEqual(reminders.bucket_for(days), expected, days)

    def test_sends_one_digest_to_owner_and_not_again(self):
        self.doc("licence_disc", -3)
        self.doc("insurance", 5)
        self.doc("roadworthy", 200)
        stats = self.run_reminders()
        self.assertEqual(stats["emails"], 1)
        self.assertEqual(stats["documents"], 2)
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.to, ["owner@a.co.za"])
        self.assertIn("2 documents need attention", msg.subject)
        self.assertIn("AA11BB GP", msg.body)
        self.assertIn("expired 3 days ago", msg.body)
        self.assertIn("expires in 5 days", msg.body)
        self.assertNotIn("Roadworthy", msg.body)
        # a second run the same day sends nothing
        self.assertEqual(self.run_reminders()["emails"], 0)
        self.assertEqual(len(mail.outbox), 1)

    def test_next_threshold_and_weekly_overdue_send_again(self):
        d = self.doc("insurance", 10)
        self.run_reminders()                       # bucket 14
        self.assertEqual(len(mail.outbox), 1)
        self.run_reminders(today=day(2))           # 8 days left -> still bucket 14, nothing new
        self.assertEqual(len(mail.outbox), 1)
        self.run_reminders(today=day(4))           # 6 days left -> bucket 7
        self.assertEqual(len(mail.outbox), 2)
        self.run_reminders(today=day(11))          # 1 day overdue -> bucket -1
        self.assertEqual(len(mail.outbox), 3)
        self.run_reminders(today=day(15))          # 5 days overdue -> same bucket
        self.assertEqual(len(mail.outbox), 3)
        self.run_reminders(today=day(18))          # 8 days overdue -> bucket -2
        self.assertEqual(len(mail.outbox), 4)

    def test_renewing_restarts_the_schedule(self):
        d = self.doc("insurance", 5)
        self.run_reminders()
        d.expiry_date = day(6)  # renewed to a new date that is also soon
        d.save()
        self.run_reminders()
        self.assertEqual(len(mail.outbox), 2)

    def test_only_owners_and_managers_are_emailed(self):
        driver = User.objects.create_user(email="driver@a.co.za", password="x" * 12)
        Membership.objects.create(user=driver, organization=self.org, role=Membership.Role.DRIVER)
        manager = User.objects.create_user(email="mgr@a.co.za", password="x" * 12)
        Membership.objects.create(user=manager, organization=self.org, role=Membership.Role.MANAGER)
        self.doc("insurance", 5)
        self.run_reminders()
        self.assertEqual(sorted(mail.outbox[0].to), ["mgr@a.co.za", "owner@a.co.za"])

    def test_plan_without_reminders_is_skipped(self):
        from accounts.models import Plan

        Subscription.objects.filter(organization=self.org).update(plan=Plan.objects.get(code="starter"))
        self.doc("insurance", 5)
        stats = self.run_reminders()
        self.assertEqual(stats["emails"], 0)
        self.assertEqual(stats["skipped_orgs"], 1)
        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(ReminderLog.objects.count(), 0)

    def test_expired_trial_is_skipped(self):
        Subscription.objects.filter(organization=self.org).update(trial_ends_at=timezone.now() - timedelta(days=1))
        self.doc("insurance", 5)
        self.assertEqual(self.run_reminders()["emails"], 0)

    def test_other_orgs_are_not_mixed(self):
        self.signup(email="owner@b.co.za", company="Org B")
        org_b = Organization.objects.get(name="Org B")
        vb = Vehicle.objects.create(organization=org_b, reg_number="BB22CC GP")
        self.doc("insurance", 5)
        VehicleDocument.objects.create(organization=org_b, vehicle=vb, doc_type="insurance", expiry_date=day(5))
        self.run_reminders()
        self.assertEqual(len(mail.outbox), 2)
        for m in mail.outbox:
            self.assertEqual(len(m.to), 1)
            if m.to == ["owner@a.co.za"]:
                self.assertNotIn("BB22CC GP", m.body)
            else:
                self.assertNotIn("AA11BB GP", m.body)

    def test_dry_run_sends_and_logs_nothing(self):
        self.doc("insurance", 5)
        out = StringIO()
        call_command("send_reminders", "--dry-run", stdout=out)
        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(ReminderLog.objects.count(), 0)
        self.assertIn("dry run", out.getvalue())

    def test_command_runs_and_deleted_documents_are_ignored(self):
        d = self.doc("insurance", 5)
        d.is_deleted = True
        d.save()
        call_command("send_reminders", stdout=StringIO())
        self.assertEqual(len(mail.outbox), 0)
