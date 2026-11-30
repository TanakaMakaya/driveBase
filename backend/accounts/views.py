from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from core.tenancy import AdminWritesOnly, IsOrgAdmin, IsOrgMember, get_membership

from .models import Invitation, Membership, User
from .serializers import (
    InvitationAcceptSerializer,
    InvitationCreateSerializer,
    MeSerializer,
    OrganizationSerializer,
    SignupSerializer,
    TeamMemberSerializer,
)


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}


class ThrottledMixin:
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class SignupView(ThrottledMixin, generics.GenericAPIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = SignupSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response({"user": MeSerializer(user).data, **tokens_for(user)}, status=status.HTTP_201_CREATED)


class LoginView(ThrottledMixin, TokenObtainPairView):
    authentication_classes = []


class RefreshView(ThrottledMixin, TokenRefreshView):
    authentication_classes = []


class MeView(generics.RetrieveAPIView):
    serializer_class = MeSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return User.objects.prefetch_related(
            "memberships__organization__subscription__plan"
        ).get(pk=self.request.user.pk)


class OrganizationView(generics.RetrieveUpdateAPIView):
    """Company settings. Any member can read; owners and managers can change."""

    serializer_class = OrganizationSerializer
    permission_classes = [AdminWritesOnly]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return get_membership(self.request).organization


class TeamView(generics.ListAPIView):
    """Members of the caller's organization."""

    serializer_class = TeamMemberSerializer
    permission_classes = [IsOrgMember]

    def get_queryset(self):
        org = get_membership(self.request).organization
        return Membership.objects.filter(organization=org).select_related("user").order_by("user__first_name")


class InvitationCreateView(generics.CreateAPIView):
    serializer_class = InvitationCreateSerializer
    permission_classes = [IsOrgAdmin]

    def perform_create(self, serializer):
        membership = get_membership(self.request)
        org = membership.organization
        plan = org.subscription.plan
        if plan.max_users is not None and org.memberships.count() >= plan.max_users:
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied(f"Your plan allows up to {plan.max_users} users. Please upgrade.")
        invite = serializer.save(organization=org, invited_by=self.request.user)
        send_mail(
            subject=f"You've been invited to {org.name} on DriveBase",
            message=f"Accept your invitation using this code: {invite.token}",
            from_email=None,
            recipient_list=[invite.email],
            fail_silently=True,
        )


class InvitationAcceptView(ThrottledMixin, APIView):
    """Public: accept an invitation. Creates the account if it does not exist."""

    permission_classes = [AllowAny]
    authentication_classes = []

    @transaction.atomic
    def post(self, request):
        s = InvitationAcceptSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = s.validated_data
        invite = (
            Invitation.objects.select_for_update()
            .select_related("organization")
            .filter(token=data["token"])
            .first()
        )
        if invite is None or not invite.is_usable:
            return Response({"detail": "This invitation is invalid or has expired."}, status=400)

        user = User.objects.filter(email__iexact=invite.email).first()
        if user is None:
            password = data.get("password")
            if not password or not data.get("first_name"):
                return Response({"detail": "first_name and password are required to create your account."}, status=400)
            try:
                password_validation.validate_password(password)
            except DjangoValidationError as exc:
                return Response({"password": exc.messages}, status=400)
            user = User.objects.create_user(
                email=invite.email,
                password=password,
                first_name=data["first_name"],
                last_name=data.get("last_name", ""),
                email_verified=True,  # they proved ownership by receiving the invite
            )
        Membership.objects.get_or_create(user=user, organization=invite.organization, defaults={"role": invite.role})
        invite.accepted_at = timezone.now()
        invite.save(update_fields=["accepted_at"])
        return Response({"user": MeSerializer(user).data, **tokens_for(user)}, status=201)
