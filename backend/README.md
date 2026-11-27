# DriveBase backend

Django + DRF API for fleet maintenance tracking. Multi-tenant (organization per company), JWT auth, plan-based feature gating.

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # SQLite is used if DATABASE_URL is empty
python manage.py migrate      # also seeds the starter / fleet / pro plans
python manage.py createsuperuser
python manage.py runserver
python manage.py test
```

API docs: http://localhost:8000/api/docs/

## Endpoints

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/signup/` | Creates user + organization + owner membership + trial, returns JWT |
| POST | `/api/auth/login/` | `{email, password}` |
| POST | `/api/auth/refresh/` | |
| GET | `/api/auth/me/` | User, memberships, role, plan and features |
| GET | `/api/auth/team/` | Members of your org |
| POST | `/api/auth/invitations/` | Owner/manager invites a driver or manager |
| POST | `/api/auth/invitations/accept/` | Public, token-based |
| CRUD | `/api/vehicles/` | Org-scoped; managers write, drivers see only their truck |

A user in several orgs sends `X-Organization-Id`; with one org it is inferred.

## Adding a new org-scoped resource

1. Model with `organization = ForeignKey(Organization)`.
2. ViewSet extending `core.tenancy.OrgScopedViewSet` (filtering and stamping are automatic).
3. Gate paid endpoints with `permission_classes = [AdminWritesOnly, RequiresFeature("exports")]`.

## Deploy (Railway + Neon)

Set: `SECRET_KEY`, `DEBUG=false`, `DATABASE_URL` (Neon pooled string), `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS` (your Cloudflare Pages URL), `CSRF_TRUSTED_ORIGINS`. `railway.json` runs migrations on start with 2 workers x 4 threads to keep memory low.

## Billing

Plans live in the DB (edit in `/admin/`). To start, set a client's `Subscription` to `active` manually after they pay by EFT; add Paystack/PayFast webhooks later.

## Not done yet

Email verification for self-signups, password reset, service/fuel/tyre records, document expiry, reminders, exports.
