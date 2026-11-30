"""Daily reminder emails for expiring documents.

Run once a day:  python manage.py send_reminders
Each document triggers an email at 30, 14, 7, 1 and 0 days before expiry, then
once a week while overdue. One digest email per organization per run.
"""

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils import timezone

from accounts.models import Membership, Subscription
from .models import ReminderLog, VehicleDocument

THRESHOLDS = (30, 14, 7, 1, 0)


def bucket_for(days_left):
    """Which reminder bucket a document is in today."""
    if days_left < 0:
        return -(1 + (-days_left - 1) // 7)  # -1 for 1-7 days overdue, -2 for 8-14, ...
    for t in sorted(THRESHOLDS):
        if days_left <= t:
            return t
    return None  # more than 30 days away


def describe(doc, days_left):
    label = doc.get_doc_type_display()
    when = doc.expiry_date.strftime("%-d %b %Y")
    if days_left < 0:
        n = -days_left
        return f"{label} for {doc.vehicle.reg_number} expired {n} day{'s' if n != 1 else ''} ago ({when})"
    if days_left == 0:
        return f"{label} for {doc.vehicle.reg_number} expires today ({when})"
    return f"{label} for {doc.vehicle.reg_number} expires in {days_left} day{'s' if days_left != 1 else ''} ({when})"


def build_email(org, overdue, soon):
    total = len(overdue) + len(soon)
    subject = f"DriveBase: {total} document{'s' if total != 1 else ''} need{'' if total != 1 else 's'} attention"
    link = f"{settings.FRONTEND_URL.rstrip('/')}/dashboard"

    text = [f"Hi,", "", f"These documents at {org.name} need attention:", ""]
    html = [f"<p>These documents at <b>{org.name}</b> need attention:</p>"]
    for title, items, colour in (("Overdue", overdue, "#9A2F1F"), ("Due soon", soon, "#6E500F")):
        if not items:
            continue
        text += [title.upper()] + [f"  - {line}" for line in items] + [""]
        html.append(f"<p style='margin:16px 0 4px;color:{colour};font-weight:600'>{title}</p><ul style='margin:0;padding-left:20px'>")
        html += [f"<li>{line}</li>" for line in items]
        html.append("</ul>")
    text += [f"Open DriveBase: {link}", "", "You get this email because you manage this fleet."]
    html.append(f"<p style='margin-top:20px'><a href='{link}' style='background:#2E7D5B;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none'>Open DriveBase</a></p>")
    return subject, "\n".join(text), "".join(html)


def run(today=None, dry_run=False, out=print):
    """Returns {'emails': n, 'documents': n, 'skipped_orgs': n}."""
    today = today or timezone.localdate()
    stats = {"emails": 0, "documents": 0, "skipped_orgs": 0}

    docs = (
        VehicleDocument.objects.filter(is_deleted=False, vehicle__is_deleted=False)
        .select_related("vehicle", "organization")
        .order_by("organization_id", "expiry_date")
    )
    by_org = {}
    for d in docs:
        days = (d.expiry_date - today).days
        bucket = bucket_for(days)
        if bucket is None:
            continue
        if ReminderLog.objects.filter(document=d, expiry_date=d.expiry_date, threshold=bucket).exists():
            continue
        by_org.setdefault(d.organization, []).append((d, days, bucket))

    for org, entries in by_org.items():
        if not org.reminders_enabled:
            stats["skipped_orgs"] += 1
            continue
        sub = Subscription.objects.filter(organization=org).select_related("plan").first()
        if sub is None or not sub.has_feature("reminders"):
            stats["skipped_orgs"] += 1
            continue
        recipients = list(
            Membership.objects.filter(
                organization=org, role__in=[Membership.Role.OWNER, Membership.Role.MANAGER]
            ).values_list("user__email", flat=True)
        )
        if not recipients:
            continue

        overdue = [describe(d, n) for d, n, _ in entries if n < 0]
        soon = [describe(d, n) for d, n, _ in entries if n >= 0]
        subject, text, html = build_email(org, overdue, soon)

        if dry_run:
            out(f"[dry run] {org.name} -> {', '.join(recipients)}: {len(entries)} document(s)")
            continue
        try:
            msg = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, recipients)
            msg.attach_alternative(html, "text/html")
            msg.send()
        except Exception as exc:  # one org failing must not stop the others
            out(f"Could not email {org.name}: {exc}")
            continue
        ReminderLog.objects.bulk_create(
            [ReminderLog(document=d, expiry_date=d.expiry_date, threshold=b) for d, _, b in entries],
            ignore_conflicts=True,
        )
        stats["emails"] += 1
        stats["documents"] += len(entries)
        out(f"Emailed {org.name}: {len(entries)} document(s) to {len(recipients)} recipient(s)")
    return stats
