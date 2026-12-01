import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { API_URL } from '../../core/config';

const MAX_SIDE = 1280;
const PASS_THROUGH = ['image/jpeg', 'image/png', 'image/webp'];

interface Presign {
  file_key: string;
  upload: { url: string; method: string; headers: Record<string, string> };
}

/** Uploads a vehicle photo: shrink it, send it to storage with a presigned link, then record it. */
@Injectable({ providedIn: 'root' })
export class VehiclePhotoService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  async upload(vehicleId: string, file: File, primary = true) {
    const blob = await this.prepare(file);
    const pre = await firstValueFrom(
      this.http.post<Presign>(`${API_URL}/uploads/presign/`, {
        purpose: 'vehicle-photos',
        content_type: blob.type,
        size: blob.size,
      }),
    );

    // fetch (not HttpClient) so our login token is never sent to the storage host
    const headers: Record<string, string> = { ...pre.upload.headers };
    if (pre.upload.url.startsWith(API_URL)) {
      // local development: the "storage" is our own API, which needs the login
      headers['Authorization'] = `Bearer ${this.auth.accessToken}`;
      const org = this.auth.orgId();
      if (org) headers['X-Organization-Id'] = org;
    }
    const res = await fetch(pre.upload.url, { method: pre.upload.method, headers, body: blob });
    if (!res.ok) throw new Error(`storage ${res.status}`);

    await firstValueFrom(
      this.http.post(`${API_URL}/vehicle-photos/`, { vehicle: vehicleId, file_key: pre.file_key, is_primary: primary }),
    );
  }

  /** Resize to at most 1280px and re-encode as JPEG (phone photos are often 5 to 10 MB). */
  private async prepare(file: File): Promise<Blob> {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      ctx.fillStyle = '#fff'; // PNGs with transparency would otherwise turn black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
      if (blob) return blob;
    } catch {
      /* fall through to sending the original */
    }
    if (PASS_THROUGH.includes(file.type)) return file;
    throw new Error('unsupported');
  }
}
