"""Document expiry: serializer, viewset and the notifications feed."""

from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from . import storage
from .models import VehicleDocument
from .serializers import StoredFileMixin, _org
from .tenancy import IsOrgMember, OrgScopedViewSet, get_membership

SOON_DAYS = 30


def days_left(expiry_date):
    return (expiry_date - timezone.localdate()).days


def status_for(days):
    if days < 0:
        return "overdue"
    if days <= SOON_DAYS:
        return "soon"
    return "valid"


class DocumentSerializer(StoredFileMixin, serializers.ModelSerializer):
    vehicle_reg = serializers.CharField(source="vehicle.reg_number", read_only=True)
    doc_type_label = serializers.CharField(source="label", read_only=True)
    days_left = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()
    file_key = serializers.CharField(write_only=True, required=False, allow_blank=True, max_length=300)

    class Meta:
        model = VehicleDocument
        fields = [
            "id", "vehicle", "vehicle_reg", "doc_type", "name", "doc_type_label", "expiry_date", "reference",
            "file_key", "url", "days_left", "status", "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]

    def get_days_left(self, obj):
        return days_left(obj.expiry_date)

    def get_status(self, obj):
        return status_for(days_left(obj.expiry_date))

    def get_url(self, obj):
        return storage.view_url(obj.file_key, self.context.get("request")) if obj.file_key else None

    def validate_file_key(self, key):
        if not key:
            return key
        return super().validate_file_key(key)

    def validate_vehicle(self, vehicle):
        if vehicle.organization_id != _org(self).id or vehicle.is_deleted:
            raise serializers.ValidationError("Vehicle not found.")
        return vehicle

    def validate(self, attrs):
        vehicle = attrs.get("vehicle") or getattr(self.instance, "vehicle", None)
        doc_type = attrs.get("doc_type") or getattr(self.instance, "doc_type", None)
        is_other = doc_type == VehicleDocument.DocType.OTHER
        name = attrs.get("name", getattr(self.instance, "name", "")) or ""
        name = " ".join(name.split())
        if is_other and not name:
            raise serializers.ValidationError({"name": "Give this document a name, for example Fire extinguisher."})
        attrs["name"] = name if is_other else ""  # standard types never carry a custom name
        qs = VehicleDocument.objects.filter(vehicle=vehicle, doc_type=doc_type, is_deleted=False)
        qs = qs.filter(name__iexact=attrs["name"]) if is_other else qs
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                {"name" if is_other else "doc_type": "This vehicle already has this document. Update its expiry date instead."}
            )
        if not attrs.get("file_key"):
            attrs.pop("file_key", None)
        return self._with_file_info(attrs)


def _scoped_documents(request):
    org = get_membership(request).organization
    qs = VehicleDocument.objects.filter(organization=org, is_deleted=False, vehicle__is_deleted=False)
    if _is_driver_request(request):
        qs = qs.filter(vehicle__assigned_driver=request.user)
    return qs.select_related("vehicle")


def _is_driver_request(request):
    membership = get_membership(request)
    return membership.role == membership.Role.DRIVER


class DocumentViewSet(OrgScopedViewSet):
    """Managers add and edit; any member may read (drivers: their truck only).
    Filter with ?vehicle=<id> and ?expiring=<days> (includes already expired)."""

    queryset = VehicleDocument.objects.filter(is_deleted=False, vehicle__is_deleted=False).select_related("vehicle")
    serializer_class = DocumentSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if _is_driver_request(self.request):
            qs = qs.filter(vehicle__assigned_driver=self.request.user)
        params = self.request.query_params
        if params.get("vehicle"):
            qs = qs.filter(vehicle_id=params["vehicle"])
        if params.get("expiring", "").isdigit():
            qs = qs.filter(expiry_date__lte=timezone.localdate() + timedelta(days=int(params["expiring"])))
        return qs

    def check_limits(self, org):
        sub = getattr(org, "subscription", None)
        if sub is None or not sub.is_entitled:
            raise PermissionDenied("Your subscription is not active.")

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted"])


class NotificationsView(APIView):
    """What needs attention right now. Derived from document dates, so an alert
    disappears as soon as the document is renewed."""

    permission_classes = [IsOrgMember]

    def get(self, request):
        cutoff = timezone.localdate() + timedelta(days=SOON_DAYS)
        docs = _scoped_documents(request).filter(expiry_date__lte=cutoff).order_by("expiry_date")
        results = []
        for d in docs:
            n = days_left(d.expiry_date)
            level = status_for(n)
            label = d.label
            results.append({
                "id": str(d.id),
                "level": level,
                "title": f"{label} {'expired' if level == 'overdue' else 'expires'}",
                "vehicle": str(d.vehicle_id),
                "vehicle_reg": d.vehicle.reg_number,
                "doc_type": d.doc_type,
                "expiry_date": d.expiry_date,
                "days_left": n,
            })
        return Response({"count": len(results), "results": results})
