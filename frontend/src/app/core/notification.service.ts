import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './config';
import { VehicleService } from '../features/vehicles/vehicle.service';

export interface Notice {
  id: string;
  level: 'overdue' | 'soon';
  title: string;
  vehicle: string;
  vehicle_reg: string;
  doc_type: string;
  expiry_date: string;
  days_left: number;
}

const CACHE = 'db-notices';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private http = inject(HttpClient);
  private vehicles = inject(VehicleService);

  readonly items = signal<Notice[]>(this.readCache());
  readonly open = signal(false);
  readonly count = computed(() => this.items().length);
  /** Shown until the first vehicle is added. */
  readonly welcome = computed(() => this.vehicles.loaded() && this.vehicles.items().length === 0);
  /** Bell badge: expiring documents plus the welcome notice. */
  readonly badge = computed(() => this.items().length + (this.welcome() ? 1 : 0));
  readonly overdue = computed(() => this.items().filter((n) => n.level === 'overdue'));
  readonly soon = computed(() => this.items().filter((n) => n.level === 'soon'));

  private timer: ReturnType<typeof setInterval> | null = null;
  private refresh = () => { this.load().catch(() => {}); };

  async load() {
    try {
      const r = await firstValueFrom(this.http.get<{ count: number; results: Notice[] }>(`${API_URL}/notifications/`));
      this.items.set(r.results);
      localStorage.setItem(CACHE, JSON.stringify(r.results));
    } catch (e) {
      if ((e as HttpErrorResponse).status !== 0) throw e; // offline: keep the cached list
    }
  }

  /** Refresh now, when the tab regains focus, when the network returns, and every 5 minutes. */
  start() {
    this.refresh();
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    window.addEventListener('focus', this.refresh);
    window.addEventListener('online', this.refresh);
    this.timer = setInterval(this.refresh, 5 * 60 * 1000);
  }

  stop() {
    window.removeEventListener('focus', this.refresh);
    window.removeEventListener('online', this.refresh);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  when(n: Notice) {
    if (n.days_left < 0) return `${-n.days_left}d overdue`;
    if (n.days_left === 0) return 'due today';
    return `${n.days_left}d left`;
  }

  private readCache(): Notice[] {
    try { return JSON.parse(localStorage.getItem(CACHE) ?? '[]'); } catch { return []; }
  }
}