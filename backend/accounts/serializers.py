from datetime import timedelta

from django.conf import settings
from django.contrib.auth import password_validation
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from .models import Invitation, Membership, Organization, Plan, Subscription, User


class SignupSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    company_name = serializers.CharField(max_length=200)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False)
    accept_terms = serializers.BooleanField()

    def validate_email(self, value):
        value = value.lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate_accept_terms(self, value):
        if not value:
            raise serializers.ValidationError("You must accept the terms and conditions.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        candidate = User(email=attrs["email"], first_name=attrs["first_name"], last_name=attrs["last_name"])
        try:
            password_validation.validate_password(attrs["password"], candidate)
        except Exception as exc:  # DjangoValidationError
            raise serializers.ValidationError({"password": list(getattr(exc, "messages", [str(exc)]))})
        return attrs

    @transaction.atomic
    def create(self, validated):
        try:
            user = User.objects.create_user(
                email=validated["email"],
                password=validated["password"],
                first_name=validated["first_name"],
                last_name=validated["last_name"],
            )
        except IntegrityError:
            raise serializers.ValidationError({"email": "An account with this email already exists."})
        org = Organization.objects.create(name=validated["company_name"].strip())
        Membership.objects.create(user=user, organization=org, role=Membership.Role.OWNER)
        plan = Plan.objects.get(code=settings.TRIAL_PLAN_CODE)
        Subscription.objects.create(
            organization=org,
            plan=plan,
            status=Subscription.Status.TRIALING,
            trial_ends_at=timezone.now() + timedelta(days=settings.TRIAL_DAYS),
        )
        return user


class PlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Plan
        fields = ["code", "name", "max_vehicles", "max_users", "features", "price_cents"]


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = PlanSerializer()
    is_entitled = serializers.BooleanField(read_only=True)

    class Meta:
        model = Subscription
        fields = ["plan", "status", "trial_ends_at", "current_period_end", "is_entitled"]


class MembershipSerializer(serializers.ModelSerializer):
    organization_id = serializers.UUIDField(source="organization.id")
    organization_name = serializers.CharField(source="organization.name")
    organization_currency = serializers.CharField(source="organization.currency")
    reminders_enabled = serializers.BooleanField(source="organization.reminders_enabled")
    subscription = SubscriptionSerializer(source="organization.subscription", read_only=True)

    class Meta:
        model = Membership
        fields = ["organization_id", "organization_name", "organization_currency", "reminders_enabled", "role", "subscription"]


class MeSerializer(serializers.ModelSerializer):
    memberships = MembershipSerializer(many=True, read_only=True)

    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name", "email_verified", "memberships"]


class TeamMemberSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="user.id")
    email = serializers.EmailField(source="user.email")
    first_name = serializers.CharField(source="user.first_name")
    last_name = serializers.CharField(source="user.last_name")

    class Meta:
        model = Membership
        fields = ["id", "email", "first_name", "last_name", "role"]


class InvitationCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invitation
        fields = ["id", "email", "role", "expires_at", "accepted_at"]
        read_only_fields = ["id", "expires_at", "accepted_at"]

    def validate_role(self, value):
        if value == Membership.Role.OWNER:
            raise serializers.ValidationError("Owners cannot be invited.")
        return value

    def validate_email(self, value):
        return value.lower()


class InvitationAcceptSerializer(serializers.Serializer):
    token = serializers.UUIDField()
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)


class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ["id", "name", "currency", "reminders_enabled"]
        read_only_fields = ["id"]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Company name is required.")
        return value
