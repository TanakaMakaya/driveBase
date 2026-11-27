import uuid

from django.conf import settings
from django.db import models

from accounts.models import Organization


class Vehicle(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="vehicles")
    reg_number = models.CharField(max_length=20)
    make = models.CharField(max_length=60, blank=True)
    model = models.CharField(max_length=60, blank=True)
    vin = models.CharField(max_length=30, blank=True)
    odometer = models.PositiveIntegerField(default=0)
    assigned_driver = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="assigned_vehicles"
    )
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["reg_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "reg_number"],
                condition=models.Q(is_deleted=False),
                name="unique_active_reg_per_org",
            )
        ]
        indexes = [models.Index(fields=["organization", "reg_number"])]

    def __str__(self):
        return self.reg_number
