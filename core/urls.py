from django.urls import path
from rest_framework.routers import DefaultRouter

from .documents import DocumentViewSet, NotificationsView
from .feedback import FeedbackView
from .exports import FleetReportView, VehicleReportView
from .fleet import DriverViewSet, FuelLogViewSet, TripViewSet
from .uploads import LocalUploadView, PresignView
from .views import AttachmentViewSet, ServiceRecordViewSet, VehiclePhotoViewSet, VehicleViewSet

router = DefaultRouter()
router.register("vehicles", VehicleViewSet, basename="vehicle")
router.register("vehicle-photos", VehiclePhotoViewSet, basename="vehicle-photo")
router.register("service-records", ServiceRecordViewSet, basename="service-record")
router.register("attachments", AttachmentViewSet, basename="attachment")
router.register("documents", DocumentViewSet, basename="document")
router.register("drivers", DriverViewSet, basename="driver")
router.register("fuel-logs", FuelLogViewSet, basename="fuel-log")
router.register("trips", TripViewSet, basename="trip")

urlpatterns = [
    path("uploads/presign/", PresignView.as_view(), name="upload-presign"),
    path("uploads/local/<path:key>", LocalUploadView.as_view(), name="upload-local"),
    path("feedback/", FeedbackView.as_view(), name="feedback"),
    path("notifications/", NotificationsView.as_view(), name="notifications"),
    path("reports/fleet/", FleetReportView.as_view(), name="report-fleet"),
    path("reports/vehicle/<str:pk>/", VehicleReportView.as_view(), name="report-vehicle"),
] + router.urls
