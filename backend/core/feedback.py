"""In-app feedback: saved to the database and emailed to the owner (FEEDBACK_TO_EMAIL)."""

import logging

from django.conf import settings
from django.core.mail import send_mail
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Feedback
from .tenancy import IsOrgMember, get_membership

log = logging.getLogger(__name__)


class FeedbackSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=Feedback.Category.choices, default=Feedback.Category.OTHER)
    message = serializers.CharField(max_length=3000)
    page = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")

    def validate_message(self, value):
        value = value.strip()
        if len(value) < 5:
            raise serializers.ValidationError("Please write a little more.")
        return value


class FeedbackView(APIView):
    permission_classes = [IsAuthenticated, IsOrgMember]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "feedback"

    def post(self, request):
        s = FeedbackSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        org = get_membership(request).organization
        fb = Feedback.objects.create(organization=org, user=request.user, **s.validated_data)

        to = getattr(settings, "FEEDBACK_TO_EMAIL", "")
        if to:
            u = request.user
            body = (
                f"{fb.get_category_display()} from {u.first_name} {u.last_name} <{u.email}>\n"
                f"Company: {org.name}\nPage: {fb.page or '-'}\n\n{fb.message}\n"
            )
            try:
                send_mail(f"[DriveBase feedback] {fb.get_category_display()} · {org.name}",
                          body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
            except Exception:  # saved already; never lose the user's message over email
                log.exception("Feedback email failed")
        return Response({"detail": "Thanks, we got it."}, status=201)
