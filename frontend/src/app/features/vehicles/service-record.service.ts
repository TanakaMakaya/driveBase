import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export interface Attachment {
  id: string; kind: 'receipt' | 'invoice' | 'photo'; url: string; content_type: string; size: number;
}
export interface ServiceRecord {
  id: string; vehicle: string; vehicle_reg: string; date: string; odometer: number | null;
  service_type: string; description: string; supplier: string;
  parts_cost: string; labour_cost: string; total_cost: string; notes: string;
  attachments: Attachment[]; created_at: string;
}
export interface ServiceInput {
  vehicle: string; date: string; odometer: number | null; service_type: string;
  description: string; supplier: string; parts_cost: string; labour_cost: string;
}

export const SERVICE_TYPES: { value: string; label: string }[] = [
  { value: 'oil_change', label: 'Oil change' },
  { value: 'general_service', label: 'General service' },
  { value: 'brakes', label: 'Brakes' },
  { value: 'tyres', label: 'Tyres' },
  { value: 'battery', label: 'Battery' },
  { value: 'repair', label: 'Repair' },
  { value: 'roadworthy', label: 'Roadworthy / COF' },
  { value: 'other', label: 'Other' },
];

interface Page<T> { next: string | null; results: T[]; }

@Injectable({ providedIn: 'root' })
export class ServiceRecordService {
  private http = inject(HttpClient);

  readonly items = signal<ServiceRecord[]>([]);
  readonly loading = signal(false);
  readonly offline = signal(false);
  readonly all = signal<ServiceRecord[]>(this.readAllCache());

  async loadFor(vehicleId: string) {
    const cacheKey = `db-services-${vehicleId}`;
    try { this.items.set(JSON.parse(localStorage.getItem(cacheKey) ?? '[]')); } catch { this.items.set([]); }

    this.loading.set(true);
    try {
      const all = await this.fetchAll(`${API_URL}/service-records/?vehicle=${vehicleId}`);
      this.items.set(all);
      localStorage.setItem(cacheKey, JSON.stringify(all));
      this.offline.set(false);
    } catch (e) {
      if ((e as HttpErrorResponse).status === 0) this.offline.set(true);
      else throw e;
    } finally {
      this.loading.set(false);
    }
  }

  async loadAll() {
    try {
      const all = await this.fetchAll(`${API_URL}/service-records/`);
      this.all.set(all);
      localStorage.setItem('db-services-all', JSON.stringify(all));
      this.offline.set(false);
    } catch (e) {
      if ((e as HttpErrorResponse).status === 0) this.offline.set(true);
      else throw e;
    }
  }

  create(input: ServiceInput) {
    return firstValueFrom(this.http.post<ServiceRecord>(`${API_URL}/service-records/`, input));
  }

  update(id: string, input: Partial<ServiceInput>) {
    return firstValueFrom(this.http.patch<ServiceRecord>(`${API_URL}/service-records/${id}/`, input));
  }

  remove(id: string) {
    return firstValueFrom(this.http.delete(`${API_URL}/service-records/${id}/`));
  }

  addAttachment(serviceRecord: string, kind: 'receipt' | 'invoice', fileKey: string) {
    return firstValueFrom(
      this.http.post(`${API_URL}/attachments/`, { service_record: serviceRecord, kind, file_key: fileKey }),
    );
  }

  private async fetchAll(firstUrl: string): Promise<ServiceRecord[]> {
    const all: ServiceRecord[] = [];
    let url: string | null = firstUrl;
    while (url) {
      const page: Page<ServiceRecord> = await firstValueFrom(this.http.get<Page<ServiceRecord>>(url));
      all.push(...page.results);
      url = page.next;
    }
    return all.sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  }

  private readAllCache(): ServiceRecord[] {
    try { return JSON.parse(localStorage.getItem('db-services-all') ?? '[]'); } catch { return []; }
  }
}