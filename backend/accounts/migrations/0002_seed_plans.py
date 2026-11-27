from django.db import migrations

PLANS = [
    {"code": "starter", "name": "Starter", "max_vehicles": 5, "max_users": 3, "price_cents": 0,
     "features": {"exports": False, "reminders": False, "audit_log": False}},
    {"code": "fleet", "name": "Fleet", "max_vehicles": 50, "max_users": 15, "price_cents": 0,
     "features": {"exports": True, "reminders": True, "audit_log": False}},
    {"code": "pro", "name": "Pro", "max_vehicles": None, "max_users": None, "price_cents": 0,
     "features": {"exports": True, "reminders": True, "audit_log": True}},
]


def seed(apps, schema_editor):
    Plan = apps.get_model("accounts", "Plan")
    for p in PLANS:
        Plan.objects.update_or_create(code=p["code"], defaults=p)


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
