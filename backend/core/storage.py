"""File storage abstraction.

Production: Cloudflare R2 (S3-compatible, private bucket). The browser uploads
straight to R2 using a short-lived presigned PUT URL, and files are viewed
through short-lived presigned GET URLs. Postgres only stores the object *key*.

Development (no R2_* env vars): files are saved under MEDIA_ROOT.
"""

import mimetypes
import os
import uuid
from pathlib import Path

from django.conf import settings

IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic"}
DOCUMENT_TYPES = IMAGE_TYPES | {"application/pdf"}
EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/heic": ".heic",
    "application/pdf": ".pdf",
}


def r2_enabled():
    return all(
        [settings.R2_ACCOUNT_ID, settings.R2_ACCESS_KEY_ID, settings.R2_SECRET_ACCESS_KEY, settings.R2_BUCKET]
    )


def _client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=f"https://{settings.R2_ACCOUNT_ID}.r2.cloudflarestorage.com",
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )


def org_prefix(org):
    return f"org/{org.id}/"


def make_key(org, folder, content_type):
    """Server-generated key: the client never chooses where a file lands."""
    ext = EXTENSIONS.get(content_type, "")
    return f"{org_prefix(org)}{folder}/{uuid.uuid4().hex}{ext}"


def key_belongs_to(org, key):
    return (
        isinstance(key, str)
        and key.startswith(org_prefix(org))
        and ".." not in key
        and "//" not in key[len(org_prefix(org)):]
    )


def local_path(key):
    return Path(settings.MEDIA_ROOT) / key


def presign_upload(key, content_type, request=None):
    """Return {url, method, headers} the client uses to upload the file."""
    if r2_enabled():
        url = _client().generate_presigned_url(
            "put_object",
            Params={"Bucket": settings.R2_BUCKET, "Key": key, "ContentType": content_type},
            ExpiresIn=settings.UPLOAD_URL_TTL,
        )
        return {"url": url, "method": "PUT", "headers": {"Content-Type": content_type}}
    path = f"/api/uploads/local/{key}"
    url = request.build_absolute_uri(path) if request else path
    return {"url": url, "method": "PUT", "headers": {"Content-Type": content_type}}


def view_url(key, request=None):
    if not key:
        return None
    if r2_enabled():
        return _client().generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.R2_BUCKET, "Key": key},
            ExpiresIn=settings.DOWNLOAD_URL_TTL,
        )
    path = f"{settings.MEDIA_URL}{key}"
    return request.build_absolute_uri(path) if request else path


def stat(key):
    """Return {size, content_type} if the object exists, else None."""
    if r2_enabled():
        from botocore.exceptions import ClientError

        try:
            head = _client().head_object(Bucket=settings.R2_BUCKET, Key=key)
        except ClientError:
            return None
        return {"size": head["ContentLength"], "content_type": head.get("ContentType", "")}
    path = local_path(key)
    if not path.is_file():
        return None
    guessed = mimetypes.guess_type(str(path))[0] or ""
    return {"size": path.stat().st_size, "content_type": guessed}


def delete(key):
    try:
        if r2_enabled():
            _client().delete_object(Bucket=settings.R2_BUCKET, Key=key)
        else:
            os.remove(local_path(key))
    except Exception:
        pass  # a missing file must never break a database delete