"""Multi-tenancy: resolve the caller's organization and scope everything to it."""

from rest_framework import permissions, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import Membership

ORG_HEADER = "HTTP_X_ORGANIZATION_ID"


def get_membership(request):
    """Return the caller's Membership for this request.

    Uses the X-Organization-Id header if present, otherwise the user's only
    membership. A user can never act in an org they are not a member of.
    """
    cached = getattr(request, "_membership", None)
    if cached is not None:
        return cached

    user = request.user
    qs = Membership.objects.select_related("organization", "organization__subscription__plan").filter(user=user)
    org_id = request.META.get(ORG_HEADER)
    if org_id:
        try:
            membership = qs.filter(organization_id=org_id).first()
        except (ValueError, TypeError):
            raise ValidationError({"detail": "Invalid X-Organization-Id header."})
        if membership is None:
            raise PermissionDenied("You are not a member of this organization.")
    else:
        memberships = list(qs[:2])
        if not memberships:
            raise PermissionDenied("You do not belong to any organization.")
        if len(memberships) > 1:
            raise ValidationError({"detail": "Multiple organizations: send the X-Organization-Id header."})
        membership = memberships[0]

    request._membership = membership
    return membership


class IsOrgMember(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and get_membership(request))


class IsOrgAdmin(permissions.BasePermission):
    """Owner or manager."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and get_membership(request).is_admin)


class AdminWritesOnly(permissions.BasePermission):
    """Any member may read; only owners/managers may write."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        membership = get_membership(request)
        if request.method in permissions.SAFE_METHODS:
            return True
        return membership.is_admin

class MemberCreateAdminModify(permissions.BasePermission):
    """Any member may read and create (drivers log services and receipts);
    only owners/managers may edit or delete."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        membership = get_membership(request)
        if request.method in permissions.SAFE_METHODS or request.method == "POST":
            return True
        return membership.is_admin
def RequiresFeature(feature):
    """Permission factory: gate an endpoint behind a plan feature."""

    class _RequiresFeature(permissions.BasePermission):
        message = f"Your plan does not include '{feature}'. Please upgrade."

        def has_permission(self, request, view):
            org = get_membership(request).organization
            sub = getattr(org, "subscription", None)
            return bool(sub and sub.has_feature(feature))

    _RequiresFeature.__name__ = f"RequiresFeature_{feature}"
    return _RequiresFeature


class OrgScopedViewSet(viewsets.ModelViewSet):
    """Base viewset. Every queryset is filtered by the caller's organization,
    and every created object is stamped with it. Subclasses set `queryset`
    (or `model`) and `serializer_class`; they never touch organization filtering.
    """

    permission_classes = [AdminWritesOnly]

    def get_queryset(self):
        org = get_membership(self.request).organization
        return super().get_queryset().filter(organization=org)

    def perform_create(self, serializer):
        org = get_membership(self.request).organization
        self.check_limits(org)
        serializer.save(organization=org)

    def check_limits(self, org):
        """Hook for plan limits (e.g. max vehicles)."""
