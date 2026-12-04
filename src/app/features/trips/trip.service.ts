import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export interface Trip {
  id: string; vehicle: string; vehicle_reg: string; driver: string | null; driver_name: string | null;
  date: string; end_date: string | null; origin: string; destination: string;
  cargo: string; customer: string; reference: string; tonnage: string | null;
  odometer_start: number; odometer_end: number | null; distance: number | null;
  status: 'on_the_road' | 'completed'; notes: string; created_at: string;
}
export interface TripInput {
  vehicle: string; driver: string | null; date: string; origin: string; destination: string;
  cargo: string; customer: string; reference: string; tonnage: string | null;
  odometer_start: number; odometer_end: number | null; notes: string;
}

interface Page<T> { next: string | null; results: T[]; }
const CACHE = 'db-trips';

@Injectable({ providedIn: 'root' })
export class TripService {
  private http = inject(HttpClient);

  readonly items = signal<Trip[]>(this.readCache());
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly offline = signal(false);

  async load() {
    this.loading.set(true);
    try {
      const all: Trip[] = [];
      let url: string | null = `${API_URL}/trips/`;
      while (url) {
        const page: Page<Trip> = await firstValueFrom(this.http.get<Page<Trip>>(url));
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

  create(input: TripInput) {
    return firstValueFrom(this.http.post<Trip>(`${API_URL}/trips/`, input));
  }

  update(id: string, patch: Partial<TripInput>) {
    return firstValueFrom(this.http.patch<Trip>(`${API_URL}/trips/${id}/`, patch));
  }

  remove(id: string) {
    return firstValueFrom(this.http.delete(`${API_URL}/trips/${id}/`));
  }

  private readCache(): Trip[] {
    try { return JSON.parse(localStorage.getItem(CACHE) ?? '[]'); } catch { return []; }
  }
}
