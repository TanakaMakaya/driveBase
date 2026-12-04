import uuid

from django.conf import settings
from django.db import models

from accounts.models import Organization


class Vehicle(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="vehicles")
    reg_number = models.CharField(max_length=20)
    name = models.CharField(max_length=80, blank=True, help_text="e.g. Tractor unit")
    year = models.PositiveSmallIntegerField(null=True, blank=True)
    make = models.CharField(max_length=60, blank=True)
    model = models.CharField(max_length=60, blank=True)
    vin = models.CharField(max_length=30, blank=True)
    odometer = models.PositiveIntegerField(default=0)
    assigned_driver = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="assigned_vehicles"
    )
    driver = models.ForeignKey("Driver", null=True, blank=True, on_delete=models.SET_NULL, related_name="vehicles")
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


class VehiclePhoto(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="+")
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="photos")
    file_key = models.CharField(max_length=300)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    caption = models.CharField(max_length=200, blank=True)
    is_primary = models.BooleanField(default=False)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_primary", "-created_at"]
        indexes = [models.Index(fields=["organization", "vehicle"])]


class ServiceRecord(models.Model):
    class ServiceType(models.TextChoices):
        OIL_CHANGE = "oil_change", "Oil change"
        GENERAL_SERVICE = "general_service", "General service"
        BRAKES = "brakes", "Brakes"
        TYRES = "tyres", "Tyres"
        BATTERY = "battery", "Battery"
        REPAIR = "repair", "Repair"
        ROADWORTHY = "roadworthy", "Roadworthy / COF"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="service_records")
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="service_records")
    date = models.DateField()
    odometer = models.PositiveIntegerField(null=True, blank=True)
    service_type = models.CharField(max_length=30, choices=ServiceType.choices, default=ServiceType.GENERAL_SERVICE)
    description = models.CharField(max_length=300, blank=True, help_text="What was done, e.g. 'Front pads and discs'")
    supplier = models.CharField(max_length=200, blank=True)
    parts_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    labour_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-created_at"]
        indexes = [
            models.Index(fields=["organization", "date"]),
            models.Index(fields=["organization", "vehicle", "date"]),
        ]

    @property
    def total_cost(self):
        return self.parts_cost + self.labour_cost


class Attachment(models.Model):
    class Kind(models.TextChoices):
        RECEIPT = "receipt", "Parts receipt"
        INVOICE = "invoice", "Labour invoice"
        PHOTO = "photo", "Photo"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="+")
    service_record = models.ForeignKey(ServiceRecord, on_delete=models.CASCADE, related_name="attachments")
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.RECEIPT)
    file_key = models.CharField(max_length=300)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["organization", "service_record"])]


class VehicleDocument(models.Model):
    """A compliance document with an expiry date: licence disc, insurance, etc.
    One active row per vehicle and type (for "Other", per custom name); renewing means updating the expiry date."""

    class DocType(models.TextChoices):
        LICENCE_DISC = "licence_disc", "Licence disc"
        INSURANCE = "insurance", "Insurance"
        ROADWORTHY = "roadworthy", "Roadworthy certificate"
        OPERATING_LICENCE = "operating_licence", "Operating licence"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="+")
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="documents")
    doc_type = models.CharField(max_length=30, choices=DocType.choices)
    name = models.CharField(max_length=80, blank=True, help_text="Custom name, used when the type is Other")
    expiry_date = models.DateField()
    reference = models.CharField(max_length=100, blank=True, help_text="Policy or certificate number")
    file_key = models.CharField(max_length=300, blank=True)
    content_type = models.CharField(max_length=100, blank=True)
    size = models.PositiveIntegerField(null=True, blank=True)
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["expiry_date"]
        constraints = [
            models.UniqueConstraint(
                fields=["vehicle", "doc_type", "name"],
                condition=models.Q(is_deleted=False),
                name="unique_active_doc_per_vehicle_type_name",
            )
        ]
        indexes = [models.Index(fields=["organization", "expiry_date"])]

    @property
    def label(self):
        """What to show people: the custom name for 'Other', otherwise the type's name."""
        if self.doc_type == self.DocType.OTHER and self.name:
            return self.name
        return self.get_doc_type_display()

    def __str__(self):
        return f"{self.vehicle} {self.label}"


class ReminderLog(models.Model):
    """Remembers which reminder emails were sent, so a daily job never repeats itself.
    Keyed by expiry date, so renewing a document starts a fresh schedule."""

    document = models.ForeignKey(VehicleDocument, on_delete=models.CASCADE, related_name="reminders")
    expiry_date = models.DateField()
    threshold = models.IntegerField(help_text="Days-before bucket (30, 14, 7, 1, 0) or -1, -2... for weekly overdue")
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["document", "expiry_date", "threshold"], name="unique_reminder_per_bucket")
        ]


class Driver(models.Model):
    """A driver is just a name and a number: they don't log in. Managers assign
    them to trucks and note them on fuel fills."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="drivers")
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=30, blank=True)
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        indexes = [models.Index(fields=["organization", "name"])]

    def __str__(self):
        return self.name


class FuelLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="+")
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="fuel_logs")
    driver = models.ForeignKey(Driver, null=True, blank=True, on_delete=models.SET_NULL, related_name="fuel_logs")
    date = models.DateField()
    odometer = models.PositiveIntegerField(null=True, blank=True)
    litres = models.DecimalField(max_digits=8, decimal_places=2)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    station = models.CharField(max_length=120, blank=True)
    file_key = models.CharField(max_length=300, blank=True)
    content_type = models.CharField(max_length=100, blank=True)
    size = models.PositiveIntegerField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-created_at"]
        indexes = [models.Index(fields=["organization", "vehicle", "date"])]


class Trip(models.Model):
    """One trip in the logbook: where a truck went, what it carried and how far it drove.

    A trip is "on the road" until a closing odometer reading is recorded, then it is completed.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="+")
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="trips")
    driver = models.ForeignKey(Driver, null=True, blank=True, on_delete=models.SET_NULL, related_name="trips")
    date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    origin = models.CharField(max_length=120)
    destination = models.CharField(max_length=120)
    cargo = models.CharField(max_length=120, blank=True)
    customer = models.CharField(max_length=120, blank=True)
    reference = models.CharField(max_length=60, blank=True, help_text="Waybill or delivery note number")
    tonnage = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    odometer_start = models.PositiveIntegerField()
    odometer_end = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-created_at"]
        indexes = [models.Index(fields=["organization", "vehicle", "date"])]

    @property
    def status(self):
        return "completed" if self.odometer_end is not None else "on_the_road"

    @property
    def distance(self):
        return None if self.odometer_end is None else self.odometer_end - self.odometer_start


class Feedback(models.Model):
    """Messages sent from the in-app Help & feedback form. Kept so nothing is lost if email fails."""

    class Category(models.TextChoices):
        IDEA = "idea", "Idea"
        BUG = "bug", "Problem"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    category = models.CharField(max_length=10, choices=Category.choices, default=Category.OTHER)
    message = models.TextField(max_length=3000)
    page = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
