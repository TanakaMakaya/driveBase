import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export type ExportKind = 'pdf' | 'xlsx';

@Injectable({ providedIn: 'root' })
export class ExportService {
  private http = inject(HttpClient);

  private slug(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vehicle';
  }

  /** Fleet report. year = '2026' or 'all'. */
  fleet(type: ExportKind, year: string) {
    return this.download(`/reports/fleet/`, type, year, `drivebase-fleet-${year}.${type}`);
  }

  /** One vehicle's report. */
  vehicle(id: string, reg: string, type: ExportKind, year: string) {
    return this.download(`/reports/vehicle/${id}/`, type, year, `drivebase-${this.slug(reg)}-${year}.${type}`);
  }

  private async download(path: string, type: ExportKind, year: string, filename: string): Promise<void> {
    if (!navigator.onLine) throw new Error('You are offline. Reports need a connection.');
    try {
      const blob = await firstValueFrom(
        this.http.get(`${API_URL}${path}`, { params: { type, year }, responseType: 'blob' }),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 403) throw new Error('Your plan does not include exports. Upgrade to the Fleet plan to download reports.');
      if (err.status === 429) throw new Error('Too many exports. Try again in a minute.');
      if (err.status === 404) throw new Error('That vehicle could not be found.');
      throw new Error('Could not create the report. Please try again.');
    }
  }
}
