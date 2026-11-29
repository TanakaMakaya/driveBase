from rest_framework import mixins, viewsets
from rest_framework.exceptions import PermissionDenied

from . import storage
from .models import Attachment, ServiceRecord, Vehicle, VehiclePhoto
from .serializers import (
    AttachmentSerializer,
    ServiceRecordSerializer,
    VehicleSerializer,
    VehiclePhotoSerializer,
)
from .tenancy import MemberCreateAdminModify, OrgScopedViewSet, get_membership


def _is_driver(request):
    membership = get_membership(request)
    return membership.role == membership.Role.DRIVER


class VehicleViewSet(OrgScopedViewSet):
    queryset = Vehicle.objects.filter(is_deleted=False).select_related("assigned_driver", "driver").prefetch_related("photos")
    serializer_class = VehicleSerializer
    search_fields = ["reg_number", "make", "model"]

    def get_queryset(self):
        qs = super().get_queryset()
        if _is_driver(self.request):  # drivers only see the truck assigned to them
            qs = qs.filter(assigned_driver=self.request.user)
        return qs

    def check_limits(self, org):
        sub = getattr(org, "subscription", None)
        if sub is None or not sub.is_entitled:
            raise PermissionDenied("Your subscription is not active.")
        limit = sub.plan.max_vehicles
        if limit is not None and Vehicle.objects.filter(organization=org, is_deleted=False).count() >= limit:
            raise PermissionDenied(f"Your plan allows up to {limit} vehicles. Please upgrade.")

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])


class VehiclePhotoViewSet(OrgScopedViewSet):
    """Managers add/remove photos; drivers can view their truck's photos.
    Filter with ?vehicle=<id>."""

    queryset = VehiclePhoto.objects.filter(vehicle__is_deleted=False).select_related("vehicle")
    serializer_class = VehiclePhotoSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        qs = super().get_queryset()
        if _is_driver(self.request):
            qs = qs.filter(vehicle__assigned_driver=self.request.user)
        vehicle = self.request.query_params.get("vehicle")
        return qs.filter(vehicle_id=vehicle) if vehicle else qs

    def perform_create(self, serializer):
        org = get_membership(self.request).organization
        vehicle = serializer.validated_data["vehicle"]
        first = not VehiclePhoto.objects.filter(vehicle=vehicle).exists()
        photo = serializer.save(
            organization=org,
            uploaded_by=self.request.user,
            is_primary=first or serializer.validated_data.get("is_primary", False),
        )
        if photo.is_primary:
            VehiclePhoto.objects.filter(vehicle=vehicle).exclude(pk=photo.pk).update(is_primary=False)

    def perform_update(self, serializer):
        photo = serializer.save()
        if photo.is_primary:
            VehiclePhoto.objects.filter(vehicle=photo.vehicle).exclude(pk=photo.pk).update(is_primary=False)

    def perform_destroy(self, instance):
        key, vehicle, was_primary = instance.file_key, instance.vehicle, instance.is_primary
        instance.delete()
        storage.delete(key)
        if was_primary:
            nxt = VehiclePhoto.objects.filter(vehicle=vehicle).first()
            if nxt:
                nxt.is_primary = True
                nxt.save(update_fields=["is_primary"])


class ServiceRecordViewSet(OrgScopedViewSet):
    """Any member may log a service (drivers: only for their truck); only
    managers may edit or delete. Filter with ?vehicle=<id>&year=2026."""

    queryset = (
        ServiceRecord.objects.filter(is_deleted=False, vehicle__is_deleted=False)
        .select_related("vehicle")
        .prefetch_related("attachments")
    )
    serializer_class = ServiceRecordSerializer
    permission_classes = [MemberCreateAdminModify]

    def get_queryset(self):
        qs = super().get_queryset()
        if _is_driver(self.request):
            qs = qs.filter(vehicle__assigned_driver=self.request.user)
        params = self.request.query_params
        if params.get("vehicle"):
            qs = qs.filter(vehicle_id=params["vehicle"])
        if params.get("year", "").isdigit():
            qs = qs.filter(date__year=int(params["year"]))
        if params.get("service_type"):
            qs = qs.filter(service_type=params["service_type"])
        return qs

    def check_limits(self, org):
        sub = getattr(org, "subscription", None)
        if sub is None or not sub.is_entitled:
            raise PermissionDenied("Your subscription is not active.")

    def perform_create(self, serializer):
        org = get_membership(self.request).organization
        self.check_limits(org)
        record = serializer.save(organization=org, created_by=self.request.user)
        vehicle = record.vehicle
        if record.odometer and record.odometer > vehicle.odometer:
            vehicle.odometer = record.odometer
            vehicle.save(update_fields=["odometer"])

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])


class AttachmentViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Receipts / invoices / photos on a service record. Filter with ?service_record=<id>."""

    queryset = Attachment.objects.filter(service_record__is_deleted=False).select_related("service_record__vehicle")
    serializer_class = AttachmentSerializer
    permission_classes = [MemberCreateAdminModify]

    def get_queryset(self):
        org = get_membership(self.request).organization
        qs = super().get_queryset().filter(organization=org)
        if _is_driver(self.request):
            qs = qs.filter(service_record__vehicle__assigned_driver=self.request.user)
        record = self.request.query_params.get("service_record")
        return qs.filter(service_record_id=record) if record else qs

    def perform_create(self, serializer):
        org = get_membership(self.request).organization
        serializer.save(organization=org, uploaded_by=self.request.user)

    def perform_destroy(self, instance):
        key = instance.file_key
        instance.delete()
        storage.delete(key)