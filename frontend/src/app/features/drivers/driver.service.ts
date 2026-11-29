import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

export interface Driver {
  id: string; name: string; phone: string; vehicle_count: number; created_at: string;
}
export interface DriverInput { name: string; phone: string; }

interface Page<T> { next: string | null; results: T[]; }
const CACHE = 'db-drivers';

@Injectable({ providedIn: 'root' })
export class DriverService {
  private http = inject(HttpClient);

  readonly items = signal<Driver[]>(this.readCache());
  readonly loaded = signal(false);
  readonly offline = signal(false);

  async load() {
    try {
      const all: Driver[] = [];
      let url: string | null = `${API_URL}/drivers/`;
      while (url) {
        const page: Page<Driver> = await firstValueFrom(this.http.get<Page<Driver>>(url));
        all.push(...page.results);
        url = page.next;
      }
      this.store(all);
      this.offline.set(false);
    } catch (e) {
      if ((e as HttpErrorResponse).status === 0) this.offline.set(true);
      else throw e;
    } finally {
      this.loaded.set(true);
    }
  }

  async create(input: DriverInput) {
    await firstValueFrom(this.http.post<Driver>(`${API_URL}/drivers/`, input));
    await this.load();
  }

  async update(id: string, input: DriverInput) {
    await firstValueFrom(this.http.patch<Driver>(`${API_URL}/drivers/${id}/`, input));
    await this.load();
  }

  async remove(id: string) {
    await firstValueFrom(this.http.delete(`${API_URL}/drivers/${id}/`));
    await this.load();
  }

  private store(list: Driver[]) {
    this.items.set(list);
    localStorage.setItem(CACHE, JSON.stringify(list));
  }

  private readCache(): Driver[] {
    try { return JSON.parse(localStorage.getItem(CACHE) ?? '[]'); } catch { return []; }
  }
}