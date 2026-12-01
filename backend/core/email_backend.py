"""Django email backend that sends through Resend's HTTPS API.

Used instead of SMTP because some hosts (including Railway on lower plans) block
outbound SMTP ports. Needs no extra packages. Set RESEND_API_KEY to enable.
"""

import json
import logging
import urllib.error
import urllib.request

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

log = logging.getLogger(__name__)
API_URL = "https://api.resend.com/emails"


class ResendEmailBackend(BaseEmailBackend):
    def send_messages(self, email_messages):
        key = getattr(settings, "RESEND_API_KEY", "")
        if not key:
            log.error("RESEND_API_KEY is not set; email not sent.")
            if not self.fail_silently:
                raise ValueError("RESEND_API_KEY is not set.")
            return 0
        sent = 0
        for m in email_messages:
            payload = {
                "from": m.from_email or settings.DEFAULT_FROM_EMAIL,
                "to": list(m.to),
                "subject": m.subject,
                "text": m.body,
            }
            if m.cc:
                payload["cc"] = list(m.cc)
            if m.bcc:
                payload["bcc"] = list(m.bcc)
            if m.reply_to:
                payload["reply_to"] = list(m.reply_to)
            for content, mimetype in getattr(m, "alternatives", []):
                if mimetype == "text/html":
                    payload["html"] = content
            req = urllib.request.Request(
                API_URL,
                data=json.dumps(payload).encode(),
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "User-Agent": "drivebase/1.0",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10):
                    sent += 1
            except urllib.error.HTTPError as exc:
                log.error("Resend rejected an email (%s): %s", exc.code, exc.read().decode(errors="replace")[:300])
                if not self.fail_silently:
                    raise
            except Exception:
                log.exception("Could not reach Resend")
                if not self.fail_silently:
                    raise
        return sent
