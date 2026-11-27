from django.urls import path
from rest_framework.routers import DefaultRouter

from .uploads import LocalUploadView, PresignView
from .views import AttachmentViewSet, ServiceRecordViewSet, VehiclePhotoViewSet, VehicleViewSet

router = DefaultRouter()
router.register("vehicles", VehicleViewSet, basename="vehicle")
router.register("vehicle-photos", VehiclePhotoViewSet, basename="vehicle-photo")
router.register("service-records", ServiceRecordViewSet, basename="service-record")
router.register("attachments", AttachmentViewSet, basename="attachment")

urlpatterns = [
    path("uploads/presign/", PresignView.as_view(), name="upload-presign"),
    path("uploads/local/<path:key>", LocalUploadView.as_view(), name="upload-local"),
] + router.urls