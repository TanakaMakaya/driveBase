import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export interface VehicleDoc {
  id: string; vehicle: string; vehicle_reg: string;
  doc_type: string; name: string; doc_type_label: string;
  expiry_date: string; reference: string; url: string | null;
  days_left: number; status: 'overdue' | 'soon' | 'valid'; updated_at: string;
}
export interface DocInput {
  vehicle: string; doc_type: string; name?: string; expiry_date: string; reference: string; file_key?: string;
}

export const DOC_TYPES: { value: string; label: string }[] = [
  { value: 'licence_disc', label: 'Licence disc' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'roadworthy', label: 'Roadworthy certificate' },
  { value: 'operating_licence', label: 'Operating licence' },
  { value: 'other', label: 'Other (your own name)' },
];

interface Page<T> { next: string | null; results: T[]; }

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private http = inject(HttpClient);

  readonly items = signal<VehicleDoc[]>([]);
  readonly loading = signal(false);
  readonly offline = signal(false);
  readonly all = signal<VehicleDoc[]>(this.readAllCache());

  async loadFor(vehicleId: string) {
    const cacheKey = `db-docs-${vehicleId}`;
    try { this.items.set(JSON.parse(localStorage.getItem(cacheKey) ?? '[]')); } catch { this.items.set([]); }
    this.loading.set(true);
    try {
      const all: VehicleDoc[] = [];
      let url: string | null = `${API_URL}/documents/?vehicle=${vehicleId}`;
      while (url) {
        const page: Page<VehicleDoc> = await firstValueFrom(this.http.get<Page<VehicleDoc>>(url));
        all.push(...page.results);
        url = page.next;
      }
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
      const all: VehicleDoc[] = [];
      let url: string | null = `${API_URL}/documents/`;
      while (url) {
        const page: Page<VehicleDoc> = await firstValueFrom(this.http.get<Page<VehicleDoc>>(url));
        all.push(...page.results);
        url = page.next;
      }
      this.all.set(all);
      localStorage.setItem('db-docs-all', JSON.stringify(all));
      this.offline.set(false);
    } catch (e) {
      if ((e as HttpErrorResponse).status === 0) this.offline.set(true);
      else throw e;
    }
  }

  private readAllCache(): VehicleDoc[] {
    try { return JSON.parse(localStorage.getItem('db-docs-all') ?? '[]'); } catch { return []; }
  }

  create(input: DocInput) {
    return firstValueFrom(this.http.post<VehicleDoc>(`${API_URL}/documents/`, input));
  }

  update(id: string, patch: Partial<DocInput>) {
    return firstValueFrom(this.http.patch<VehicleDoc>(`${API_URL}/documents/${id}/`, patch));
  }

  remove(id: string) {
    return firstValueFrom(this.http.delete(`${API_URL}/documents/${id}/`));
  }
}