import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './config';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

@Injectable({ providedIn: 'root' })
export class UploadService {
  private http = inject(HttpClient);

  /** Returns the file_key to save on the record. */
  async upload(file: File, purpose: 'attachments' | 'vehicle-photos'): Promise<string> {
    const p = await firstValueFrom(
      this.http.post<{ file_key: string; upload: { url: string; method: string; headers: Record<string, string> } }>(
        `${API_URL}/uploads/presign/`,
        { purpose, content_type: file.type, size: file.size },
      ),
    );
    await firstValueFrom(
      this.http.request(p.upload.method, p.upload.url, {
        body: file,
        headers: p.upload.headers,
        responseType: 'text',
      }),
    );
    return p.file_key;
  }
}