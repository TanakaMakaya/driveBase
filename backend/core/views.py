from rest_framework.exceptions import PermissionDenied

from .models import Vehicle
from .serializers import VehicleSerializer
from .tenancy import OrgScopedViewSet, get_membership


class VehicleViewSet(OrgScopedViewSet):
    queryset = Vehicle.objects.filter(is_deleted=False).select_related("assigned_driver")
    serializer_class = VehicleSerializer
    search_fields = ["reg_number", "make", "model"]

    def get_queryset(self):
        qs = super().get_queryset()
        membership = get_membership(self.request)
        # Drivers only see the truck assigned to them.
        if membership.role == membership.Role.DRIVER:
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
