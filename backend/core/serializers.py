from decimal import Decimal

from rest_framework import serializers

from accounts.models import Membership

from . import storage
from .models import Attachment, Driver, ServiceRecord, Vehicle, VehiclePhoto
from .tenancy import get_membership


def _org(serializer):
    return get_membership(serializer.context["request"]).organization


def _is_driver(serializer):
    membership = get_membership(serializer.context["request"])
    return membership.role == Membership.Role.DRIVER


class VehicleSerializer(serializers.ModelSerializer):
    primary_photo_url = serializers.SerializerMethodField()
    driver_name = serializers.CharField(source="driver.name", read_only=True, default=None)

    class Meta:
        model = Vehicle
        fields = [
            "id", "reg_number", "name", "year", "make", "model", "vin", "odometer",
            "assigned_driver", "driver", "driver_name", "primary_photo_url", "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_primary_photo_url(self, obj):
        photos = list(obj.photos.all())  # ordered primary-first; prefetched by the view
        return storage.view_url(photos[0].file_key, self.context.get("request")) if photos else None

    def validate_year(self, value):
        if value is not None and not (1950 <= value <= 2100):
            raise serializers.ValidationError("Enter a valid year.")
        return value

    def validate_reg_number(self, value):
        value = value.strip().upper()
        qs = Vehicle.objects.filter(organization=_org(self), reg_number=value, is_deleted=False)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A vehicle with this registration already exists.")
        return value

    def validate_driver(self, driver):
        if driver is not None and (driver.organization_id != _org(self).id or driver.is_deleted):
            raise serializers.ValidationError("Driver not found.")
        return driver

    def validate_assigned_driver(self, user):
        if user is None:
            return user
        if not Membership.objects.filter(user=user, organization=_org(self)).exists():
            raise serializers.ValidationError("This user is not a member of your organization.")
        return user


class StoredFileMixin:
    """Validates a file_key that was obtained from /api/uploads/presign/ and
    uploaded. Never trusts the client about type or size: both are read back
    from storage."""

    allowed_types = storage.DOCUMENT_TYPES

    def validate_file_key(self, key):
        org = _org(self)
        if not storage.key_belongs_to(org, key):
            raise serializers.ValidationError("Invalid file key.")
        info = storage.stat(key)
        if info is None:
            raise serializers.ValidationError("File not found. Upload it before saving.")
        if info["content_type"] not in self.allowed_types:
            raise serializers.ValidationError("This file type is not allowed.")
        self._file_info = info
        return key

    def _with_file_info(self, validated):
        info = getattr(self, "_file_info", None)
        if info:
            validated["content_type"] = info["content_type"]
            validated["size"] = info["size"]
        return validated


class VehiclePhotoSerializer(StoredFileMixin, serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    allowed_types = storage.IMAGE_TYPES

    class Meta:
        model = VehiclePhoto
        fields = ["id", "vehicle", "file_key", "url", "caption", "is_primary", "content_type", "size", "created_at"]
        read_only_fields = ["id", "content_type", "size", "created_at"]
        extra_kwargs = {"file_key": {"write_only": True}}

    def get_url(self, obj):
        return storage.view_url(obj.file_key, self.context.get("request"))

    def validate_vehicle(self, vehicle):
        if vehicle.organization_id != _org(self).id or vehicle.is_deleted:
            raise serializers.ValidationError("Vehicle not found.")
        return vehicle

    def validate(self, attrs):
        return self._with_file_info(attrs)


class AttachmentSerializer(StoredFileMixin, serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = Attachment
        fields = ["id", "service_record", "kind", "file_key", "url", "content_type", "size", "created_at"]
        read_only_fields = ["id", "content_type", "size", "created_at"]
        extra_kwargs = {"file_key": {"write_only": True}}

    def get_url(self, obj):
        return storage.view_url(obj.file_key, self.context.get("request"))

    def validate_service_record(self, record):
        if record.organization_id != _org(self).id or record.is_deleted:
            raise serializers.ValidationError("Service record not found.")
        if _is_driver(self) and record.vehicle.assigned_driver_id != self.context["request"].user.id:
            raise serializers.ValidationError("Service record not found.")
        return record

    def validate(self, attrs):
        return self._with_file_info(attrs)


class AttachmentReadSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = Attachment
        fields = ["id", "kind", "url", "content_type", "size"]

    def get_url(self, obj):
        return storage.view_url(obj.file_key, self.context.get("request"))


class ServiceRecordSerializer(serializers.ModelSerializer):
    parts_cost = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), default=Decimal("0"))
    labour_cost = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), default=Decimal("0"))
    total_cost = serializers.DecimalField(max_digits=13, decimal_places=2, read_only=True)
    vehicle_reg = serializers.CharField(source="vehicle.reg_number", read_only=True)
    attachments = AttachmentReadSerializer(many=True, read_only=True)

    class Meta:
        model = ServiceRecord
        fields = [
            "id", "vehicle", "vehicle_reg", "date", "odometer", "service_type", "description", "supplier",
            "parts_cost", "labour_cost", "total_cost", "notes", "attachments", "created_by", "created_at",
        ]
        read_only_fields = ["id", "created_by", "created_at"]

    def validate_vehicle(self, vehicle):
        if vehicle.organization_id != _org(self).id or vehicle.is_deleted:
            raise serializers.ValidationError("Vehicle not found.")
        if _is_driver(self) and vehicle.assigned_driver_id != self.context["request"].user.id:
            raise serializers.ValidationError("Vehicle not found.")
        return vehicle
