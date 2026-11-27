from django.conf import settings
from django.http import Http404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from . import storage
from .tenancy import IsOrgMember, get_membership

FOLDERS = {"vehicle-photos": storage.IMAGE_TYPES, "attachments": storage.DOCUMENT_TYPES}


class PresignSerializer(serializers.Serializer):
    purpose = serializers.ChoiceField(choices=list(FOLDERS))
    content_type = serializers.CharField(max_length=100)
    size = serializers.IntegerField(min_value=1)

    def validate(self, attrs):
        if attrs["content_type"] not in FOLDERS[attrs["purpose"]]:
            raise serializers.ValidationError({"content_type": "This file type is not allowed here."})
        if attrs["size"] > settings.UPLOAD_MAX_BYTES:
            mb = settings.UPLOAD_MAX_BYTES // (1024 * 1024)
            raise serializers.ValidationError({"size": f"Files must be {mb} MB or smaller."})
        return attrs


class PresignView(APIView):
    """Step 1 of an upload: ask for a short-lived link to send the file to."""

    permission_classes = [IsOrgMember]

    def post(self, request):
        s = PresignSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        org = get_membership(request).organization
        key = storage.make_key(org, s.validated_data["purpose"], s.validated_data["content_type"])
        upload = storage.presign_upload(key, s.validated_data["content_type"], request)
        return Response({"file_key": key, "upload": upload}, status=status.HTTP_201_CREATED)


class LocalUploadView(APIView):
    """Development only: stands in for R2 so uploads work without a bucket."""

    permission_classes = [IsOrgMember]
    parser_classes = []  # raw body, read below

    def put(self, request, key):
        if storage.r2_enabled():
            raise Http404
        org = get_membership(request).organization
        if not storage.key_belongs_to(org, key):
            return Response({"detail": "Invalid file key."}, status=status.HTTP_403_FORBIDDEN)
        try:
            length = int(request.META.get("CONTENT_LENGTH") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > settings.UPLOAD_MAX_BYTES:
            return Response({"detail": "Invalid file size."}, status=status.HTTP_400_BAD_REQUEST)
        path = storage.local_path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(request._request.body)
        return Response(status=status.HTTP_200_OK)