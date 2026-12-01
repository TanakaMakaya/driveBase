"""Password reset and Google sign-in."""

import json
import logging
import urllib.parse
import urllib.request
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Membership, Organization, Plan, Subscription, User
from .serializers import MeSerializer
from .views import tokens_for

log = logging.getLogger(__name__)


# ---------------------------------------------------------------- password reset

class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False)


class ResetThrottled:
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset"
    permission_classes = [AllowAny]
    authentication_classes = []


def reset_link(user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    base = settings.FRONTEND_URL.rstrip("/")
    return f"{base}/reset-password?uid={uid}&token={token}"


def send_reset_email(user):
    link = reset_link(user)
    name = user.first_name or "there"
    minutes = settings.PASSWORD_RESET_TIMEOUT // 60
    text = (
        f"Hi {name},\n\n"
        f"Use this link to choose a new DriveBase password (it works for {minutes} minutes):\n{link}\n\n"
        "If you did not ask for this, you can ignore this email. Your password has not changed.\n"
    )
    html = (
        f"<p>Hi {name},</p>"
        f"<p>Use the button below to choose a new DriveBase password. It works for {minutes} minutes.</p>"
        f'<p><a href="{link}" style="background:#2E7D5B;color:#fff;padding:10px 18px;'
        f'border-radius:8px;text-decoration:none;display:inline-block">Reset password</a></p>'
        f'<p style="color:#666;font-size:13px">Or paste this link into your browser:<br>{link}</p>'
        '<p style="color:#666;font-size:13px">If you did not ask for this, ignore this email. '
        "Your password has not changed.</p>"
    )
    send_mail("Reset your DriveBase password", text, None, [user.email], html_message=html, fail_silently=True)


class PasswordResetRequestView(ResetThrottled, APIView):
    """Always answers the same way, so it cannot be used to find out who has an account."""

    def post(self, request):
        s = PasswordResetRequestSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=s.validated_data["email"], is_active=True).first()
        if user:
            send_reset_email(user)
        return Response({"detail": "If that email has an account, a reset link is on its way."})


class PasswordResetConfirmView(ResetThrottled, APIView):
    def post(self, request):
        s = PasswordResetConfirmSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        invalid = Response({"detail": "This reset link is invalid or has expired."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=force_str(urlsafe_base64_decode(d["uid"])), is_active=True)
        except (User.DoesNotExist, ValueError, TypeError, OverflowError, DjangoValidationError):
            return invalid
        if not default_token_generator.check_token(user, d["token"]):
            return invalid
        if d["password"] != d["password_confirm"]:
            return Response({"password_confirm": ["Passwords do not match."]}, status=400)
        try:
            password_validation.validate_password(d["password"], user)
        except DjangoValidationError as exc:
            return Response({"password": exc.messages}, status=400)
        user.set_password(d["password"])
        user.email_verified = True  # they proved they own the inbox
        user.save(update_fields=["password", "email_verified"])
        return Response({"detail": "Password updated. You can sign in now."})


# ---------------------------------------------------------------- Google sign-in

GOOGLE_TOKENINFO = "https://oauth2.googleapis.com/tokeninfo"
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


class GoogleTokenError(Exception):
    pass


def verify_google_credential(credential):
    """Ask Google to validate the ID token, then check it was issued for our app."""
    client_id = settings.GOOGLE_CLIENT_ID
    url = f"{GOOGLE_TOKENINFO}?{urllib.parse.urlencode({'id_token': credential})}"
    try:
        with urllib.request.urlopen(url, timeout=8) as resp:
            info = json.loads(resp.read().decode())
    except Exception as exc:
        raise GoogleTokenError("Google could not verify this sign-in.") from exc
    if info.get("aud") != client_id or info.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenError("This Google sign-in was not issued for DriveBase.")
    if str(info.get("email_verified")).lower() != "true" or not info.get("email"):
        raise GoogleTokenError("Your Google email address is not verified.")
    return info


class GoogleSignInSerializer(serializers.Serializer):
    credential = serializers.CharField()
    company_name = serializers.CharField(max_length=200, required=False, allow_blank=True)
    accept_terms = serializers.BooleanField(required=False, default=False)


class GoogleSignInView(APIView):
    """Sign in (or sign up) with a Google ID token.

    Existing account -> logged in. New account -> first call answers
    needs_company; the app asks for a company name and calls again.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        if not settings.GOOGLE_CLIENT_ID:
            return Response({"detail": "Google sign-in is not set up yet."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        s = GoogleSignInSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        try:
            info = verify_google_credential(d["credential"])
        except GoogleTokenError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        email = info["email"].lower()
        first = info.get("given_name") or (info.get("name") or "").split(" ")[0]
        last = info.get("family_name") or ""

        user = User.objects.filter(email__iexact=email).first()
        if user:
            if not user.is_active:
                return Response({"detail": "This account is disabled."}, status=status.HTTP_403_FORBIDDEN)
            if not user.email_verified:
                user.email_verified = True
                user.save(update_fields=["email_verified"])
            return Response({"user": MeSerializer(user).data, **tokens_for(user)})

        company = (d.get("company_name") or "").strip()
        if not company:
            return Response({"needs_company": True, "email": email, "first_name": first, "last_name": last})
        if not d.get("accept_terms"):
            return Response({"accept_terms": ["You must accept the terms and conditions."]}, status=400)

        with transaction.atomic():
            user = User.objects.create_user(
                email=email, password=None, first_name=first, last_name=last, email_verified=True
            )
            user.set_unusable_password()
            user.save(update_fields=["password"])
            org = Organization.objects.create(name=company)
            Membership.objects.create(user=user, organization=org, role=Membership.Role.OWNER)
            Subscription.objects.create(
                organization=org,
                plan=Plan.objects.get(code=settings.TRIAL_PLAN_CODE),
                status=Subscription.Status.TRIALING,
                trial_ends_at=timezone.now() + timedelta(days=settings.TRIAL_DAYS),
            )
        return Response({"user": MeSerializer(user).data, **tokens_for(user)}, status=status.HTTP_201_CREATED)
