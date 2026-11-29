"""Drivers (name + phone, no login) and the fuel log."""

from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from .models import Driver, FuelLog, Vehicle
from .serializers import StoredFileMixin, _org
from .tenancy import OrgScopedViewSet, get_membership


class DriverSerializer(serializers.ModelSerializer):
    vehicle_count = serializers.SerializerMethodField()

    class Meta:
        model = Driver
        fields = ["id", "name", "phone", "vehicle_count", "created_at"]
        read_only_fields = ["id", "created_at"]

    def get_vehicle_count(self, obj):
        return sum(1 for v in obj.vehicles.all() if not v.is_deleted)

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Enter a name.")
        return value


class DriverViewSet(OrgScopedViewSet):
    queryset = Driver.objects.filter(is_deleted=False).prefetch_related("vehicles")
    serializer_class = DriverSerializer

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])
        Vehicle.objects.filter(driver=instance).update(driver=None)


class FuelLogSerializer(StoredFileMixin, serializers.ModelSerializer):
    litres = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=Decimal("0.01"))
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"))
    vehicle_reg = serializers.CharField(source="vehicle.reg_number", read_only=True)
    driver_name = serializers.CharField(source="driver.name", read_only=True, default=None)
    price_per_litre = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()
    file_key = serializers.CharField(write_only=True, required=False, allow_blank=True, max_length=300)

    class Meta:
        model = FuelLog
        fields = [
            "id", "vehicle", "vehicle_reg", "driver", "driver_name", "date", "odometer", "litres", "amount",
            "price_per_litre", "station", "file_key", "url", "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_price_per_litre(self, obj):
        return str((obj.amount / obj.litres).quantize(Decimal("0.01"))) if obj.litres else None

    def get_url(self, obj):
        from . import storage

        return storage.view_url(obj.file_key, self.context.get("request")) if obj.file_key else None

    def validate_file_key(self, key):
        return key if not key else super().validate_file_key(key)

    def validate_vehicle(self, vehicle):
        if vehicle.organization_id != _org(self).id or vehicle.is_deleted:
            raise serializers.ValidationError("Vehicle not found.")
        return vehicle

    def validate_driver(self, driver):
        if driver is not None and (driver.organization_id != _org(self).id or driver.is_deleted):
            raise serializers.ValidationError("Driver not found.")
        return driver

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("The date can't be in the future.")
        return value

    def validate(self, attrs):
        if not attrs.get("file_key"):
            attrs.pop("file_key", None)
        return self._with_file_info(attrs)


class FuelLogViewSet(OrgScopedViewSet):
    """Managers add, edit and delete fills. Filter with ?vehicle=<id>, ?driver=<id>, ?year=2026."""

    queryset = FuelLog.objects.filter(is_deleted=False, vehicle__is_deleted=False).select_related("vehicle", "driver")
    serializer_class = FuelLogSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if get_membership(self.request).role == "driver":
            qs = qs.filter(vehicle__assigned_driver=self.request.user)
        p = self.request.query_params
        if p.get("vehicle"):
            qs = qs.filter(vehicle_id=p["vehicle"])
        if p.get("driver"):
            qs = qs.filter(driver_id=p["driver"])
        if p.get("year", "").isdigit():
            qs = qs.filter(date__year=int(p["year"]))
        return qs

    def check_limits(self, org):
        sub = getattr(org, "subscription", None)
        if sub is None or not sub.is_entitled:
            raise PermissionDenied("Your subscription is not active.")

    def perform_create(self, serializer):
        org = get_membership(self.request).organization
        self.check_limits(org)
        log = serializer.save(organization=org, created_by=self.request.user)
        vehicle = log.vehicle
        if log.odometer and log.odometer > vehicle.odometer:
            vehicle.odometer = log.odometer
            vehicle.save(update_fields=["odometer"])

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])
