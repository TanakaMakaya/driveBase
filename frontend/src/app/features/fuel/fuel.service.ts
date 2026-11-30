import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export interface FuelLog {
  id: string; vehicle: string; vehicle_reg: string; driver: string | null; driver_name: string | null;
  date: string; odometer: number | null; litres: string; amount: string; price_per_litre: string | null;
  station: string; url: string | null; created_at: string;
}
export interface FuelInput {
  vehicle: string; driver: string | null; date: string; odometer: number | null;
  litres: string; amount: string; station: string; file_key?: string;
}

interface Page<T> { next: string | null; results: T[]; }
const CACHE = 'db-fuel';

@Injectable({ providedIn: 'root' })
export class FuelService {
  private http = inject(HttpClient);

  readonly items = signal<FuelLog[]>(this.readCache());
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly offline = signal(false);

  async load() {
    this.loading.set(true);
    try {
      const all: FuelLog[] = [];
      let url: string | null = `${API_URL}/fuel-logs/`;
      while (url) {
        const page: Page<FuelLog> = await firstValueFrom(this.http.get<Page<FuelLog>>(url));
        all.push(...page.results);
        url = page.next;
      }
      this.items.set(all);
      localStorage.setItem(CACHE, JSON.stringify(all));
      this.offline.set(false);
    } catch (e) {
      if ((e as HttpErrorResponse).status === 0) this.offline.set(true);
      else throw e;
    } finally {
      this.loading.set(false);
      this.loaded.set(true);
    }
  }

  create(input: FuelInput) {
    return firstValueFrom(this.http.post<FuelLog>(`${API_URL}/fuel-logs/`, input));
  }

  update(id: string, patch: Partial<FuelInput>) {
    return firstValueFrom(this.http.patch<FuelLog>(`${API_URL}/fuel-logs/${id}/`, patch));
  }

  remove(id: string) {
    return firstValueFrom(this.http.delete(`${API_URL}/fuel-logs/${id}/`));
  }

  private readCache(): FuelLog[] {
    try { return JSON.parse(localStorage.getItem(CACHE) ?? '[]'); } catch { return []; }
  }
}