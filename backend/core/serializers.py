from rest_framework import serializers

from accounts.models import Membership

from .models import Vehicle
from .tenancy import get_membership


class VehicleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vehicle
        fields = ["id", "reg_number", "make", "model", "vin", "odometer", "assigned_driver", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_reg_number(self, value):
        value = value.strip().upper()
        org = get_membership(self.context["request"]).organization
        qs = Vehicle.objects.filter(organization=org, reg_number=value, is_deleted=False)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A vehicle with this registration already exists.")
        return value

    def validate_assigned_driver(self, user):
        if user is None:
            return user
        org = get_membership(self.context["request"]).organization
        if not Membership.objects.filter(user=user, organization=org).exists():
            raise serializers.ValidationError("This user is not a member of your organization.")
        return user
