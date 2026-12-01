import { setCurrency } from '../shared/currency';
import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal, effect } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './config';

export interface Subscription {
  plan: { code: string; name: string; max_vehicles: number; max_users: number; features: string[] };
  status: string;
  trial_ends_at: string | null;
  is_entitled: boolean;
}
export interface Membership {
  organization_id: string;
  organization_name: string;
  organization_currency?: string;
  reminders_enabled?: boolean;
  role: 'owner' | 'manager' | 'driver' | 'viewer';
  subscription: Subscription | null;
}
export interface Me {
  id: string; email: string; first_name: string; last_name: string;
  email_verified: boolean; memberships: Membership[];
}
export interface GoogleResult {
  needs_company?: boolean; email?: string; first_name?: string; last_name?: string;
  user?: Me; access?: string; refresh?: string;
}
export interface SignupPayload {
  first_name: string; last_name: string; email: string; company_name: string;
  password: string; password_confirm: string; accept_terms: boolean;
}

const K = { access: 'db-access', refresh: 'db-refresh', me: 'db-me' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly user = signal<Me | null>(this.readMe());
  readonly isLoggedIn = computed(() => !!this.user() && !!this.accessToken);
  readonly membership = computed(() => this.user()?.memberships[0] ?? null);
  readonly orgId = computed(() => this.membership()?.organization_id ?? null);
  private readonly syncCurrency = effect(() => {
    const c = this.membership()?.organization_currency;
    if (c) setCurrency(c);
  });
  readonly orgName = computed(() => this.membership()?.organization_name ?? '');
  readonly fullName = computed(() => {
    const u = this.user();
    return u ? `${u.first_name} ${u.last_name}`.trim() : '';
  });
  readonly initials = computed(() => {
    const u = this.user();
    return u ? ((u.first_name[0] ?? '') + (u.last_name[0] ?? '')).toUpperCase() : '';
  });
  readonly orgInitials = computed(() =>
    this.orgName().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
  );
  readonly trialDaysLeft = computed(() => {
    const t = this.membership()?.subscription?.trial_ends_at;
    if (!t) return null;
    return Math.max(0, Math.ceil((new Date(t).getTime() - Date.now()) / 86_400_000));
  });

  get accessToken() { return localStorage.getItem(K.access); }
  get refreshToken() { return localStorage.getItem(K.refresh); }

  async login(email: string, password: string) {
    this.clearLocalData(); // never show a previous account's cached data
    const t = await firstValueFrom(
      this.http.post<{ access: string; refresh: string }>(`${API_URL}/auth/login/`, { email, password }),
    );
    this.saveTokens(t.access, t.refresh);
    await this.loadMe();
  }

  async signup(payload: SignupPayload) {
    this.clearLocalData();
    const r = await firstValueFrom(
      this.http.post<{ user: Me; access: string; refresh: string }>(`${API_URL}/auth/signup/`, payload),
    );
    this.saveTokens(r.access, r.refresh);
    this.setMe(r.user);
  }

  /** Google sign-in. A new Google user first gets needs_company, then calls again with a company name. */
  async googleSignIn(credential: string, extra?: { company_name: string; accept_terms: boolean }): Promise<GoogleResult> {
    const r = await firstValueFrom(
      this.http.post<GoogleResult>(`${API_URL}/auth/google/`, { credential, ...extra }),
    );
    if (r.access && r.refresh && r.user) {
      this.clearLocalData();
      this.saveTokens(r.access, r.refresh);
      this.setMe(r.user);
    }
    return r;
  }

  async forgotPassword(email: string) {
    await firstValueFrom(this.http.post(`${API_URL}/auth/password-reset/`, { email }));
  }

  async resetPassword(p: { uid: string; token: string; password: string; password_confirm: string }) {
    await firstValueFrom(this.http.post(`${API_URL}/auth/password-reset/confirm/`, p));
  }

  async loadMe() {
    const me = await firstValueFrom(this.http.get<Me>(`${API_URL}/auth/me/`));
    this.setMe(me);
  }

  async refresh(): Promise<boolean> {
    const refresh = this.refreshToken;
    if (!refresh) return false;
    try {
      const t = await firstValueFrom(
        this.http.post<{ access: string; refresh?: string }>(`${API_URL}/auth/refresh/`, { refresh }),
      );
      this.saveTokens(t.access, t.refresh ?? refresh);
      return true;
    } catch {
      return false;
    }
  }

  logout() {
    this.clearLocalData();
    this.user.set(null);
    // full page load: wipes every service's in-memory data so the next account starts clean
    window.location.assign('/login');
  }

  /** Removes tokens and all cached data (db-*), keeping only the theme choice. */
  private clearLocalData() {
    const keep = new Set(['db-theme']);
    Object.keys(localStorage)
      .filter((k) => k.startsWith('db-') && !keep.has(k))
      .forEach((k) => localStorage.removeItem(k));
  }

  private saveTokens(access: string, refresh: string) {
    localStorage.setItem(K.access, access);
    localStorage.setItem(K.refresh, refresh);
  }
  private setMe(me: Me) {
    localStorage.setItem(K.me, JSON.stringify(me));
    this.user.set(me);
  }
  private readMe(): Me | null {
    try { return JSON.parse(localStorage.getItem(K.me) ?? 'null'); } catch { return null; }
  }
}