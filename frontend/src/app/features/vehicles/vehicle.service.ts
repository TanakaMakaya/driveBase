import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export interface Vehicle {
  id: string;
  reg_number: string;
  name: string;
  year: number | null;
  make: string;
  model: string;
  vin: string;
  odometer: number;
  driver: string | null;
  driver_name: string | null;
  primary_photo_url: string | null;
  created_at: string;
}
export type VehicleInput = Partial<
  Omit<Vehicle, 'id' | 'created_at' | 'primary_photo_url' | 'driver_name'>
>;

interface Page<T> { count: number; next: string | null; results: T[]; }

const CACHE = 'db-vehicles';

@Injectable({ providedIn: 'root' })
export class VehicleService {
  private http = inject(HttpClient);

  readonly items = signal<Vehicle[]>(this.readCache());
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly offline = signal(false);

  async load() {
    this.loading.set(true);
    try {
      const all: Vehicle[] = [];
      let url: string | null = `${API_URL}/vehicles/`;
      while (url) {
        const page: Page<Vehicle> = await firstValueFrom(this.http.get<Page<Vehicle>>(url));
        all.push(...page.results);
        url = page.next;
      }
      this.store(all);
      this.offline.set(false);
    } catch (e) {
      if ((e as HttpErrorResponse).status === 0) this.offline.set(true);
      else throw e;
    } finally {
      this.loading.set(false);
      this.loaded.set(true);
    }
  }

  async create(input: VehicleInput) {
    const v = await firstValueFrom(this.http.post<Vehicle>(`${API_URL}/vehicles/`, input));
    this.store([...this.items(), v].sort((a, b) => a.reg_number.localeCompare(b.reg_number)));
    return v;
  }

  async update(id: string, patch: VehicleInput) {
    const v = await firstValueFrom(this.http.patch<Vehicle>(`${API_URL}/vehicles/${id}/`, patch));
    this.store(this.items().map((x) => (x.id === id ? v : x)));
    return v;
  }

  async remove(id: string) {
    await firstValueFrom(this.http.delete(`${API_URL}/vehicles/${id}/`));
    this.store(this.items().filter((x) => x.id !== id));
  }

  private store(list: Vehicle[]) {
    this.items.set(list);
    localStorage.setItem(CACHE, JSON.stringify(list));
  }

  private readCache(): Vehicle[] {
    try { return JSON.parse(localStorage.getItem(CACHE) ?? '[]'); } catch { return []; }
  }
}