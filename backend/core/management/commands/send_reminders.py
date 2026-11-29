from datetime import date

from django.core.management.base import BaseCommand

from core import reminders


class Command(BaseCommand):
    help = "Email owners and managers about documents that are expiring or overdue. Run once a day."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Show who would be emailed; send nothing.")
        parser.add_argument("--date", help="Pretend today is YYYY-MM-DD (for testing).")

    def handle(self, *args, **opts):
        today = date.fromisoformat(opts["date"]) if opts["date"] else None
        stats = reminders.run(today=today, dry_run=opts["dry_run"], out=self.stdout.write)
        self.stdout.write(self.style.SUCCESS(
            f"Done: {stats['emails']} email(s), {stats['documents']} document(s), {stats['skipped_orgs']} org(s) skipped (plan has no reminders)."
        ))
