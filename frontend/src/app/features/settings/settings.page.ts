import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';
import { AuthService } from '../../core/auth.service';
import { setCurrency } from '../../shared/currency';

interface Org { id: string; name: string; currency: 'ZAR' | 'USD'; reminders_enabled: boolean; }

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <div class="max-w-3xl space-y-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">ACCOUNT</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Company settings</h1>
        <p class="mt-3.5 max-w-xl text-lg text-muted">Company details and preferences.</p>
      </div>

      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-6">
        <section class="rounded-3xl border border-line bg-card p-7">
          <h2 class="text-[13px] font-semibold uppercase tracking-[.16em]">Company</h2>
          <label class="mt-4 block text-sm font-medium" for="name">Company name</label>
          <input id="name" formControlName="name" maxlength="200"
            class="mt-1 h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm text-text" />
          @if (form.controls.name.touched && form.controls.name.invalid) {
            <p class="mt-1 text-sm text-over-fg">Company name is required.</p>
          }

          <label class="mt-4 block text-sm font-medium" for="cur">Currency</label>
          <select id="cur" formControlName="currency"
            class="mt-1 h-10 w-full max-w-xs rounded-lg border border-line bg-bg px-3 text-sm text-text">
            <option value="ZAR">Rand (R)</option>
            <option value="USD">US dollar ($)</option>
          </select>
          <p class="mt-1 text-xs text-muted">Used for costs across the app and in PDF and Excel reports. Amounts are not converted.</p>
        </section>

        <section class="rounded-3xl border border-line bg-card p-7">
          <h2 class="text-[13px] font-semibold uppercase tracking-[.16em]">Notifications</h2>
          <label class="mt-4 flex cursor-pointer items-start gap-3">
            <input type="checkbox" formControlName="reminders_enabled" class="mt-1 h-4 w-4" style="accent-color:#2E7D5B" />
            <span class="text-sm">
              <span class="font-medium">Email me about expiring documents</span><br />
              <span class="text-muted">Owners and managers get one digest when a licence disc, insurance or roadworthy is due or overdue.</span>
            </span>
          </label>
        </section>

        @if (error()) { <p class="text-sm text-over-fg" role="alert">{{ error() }}</p> }
        @if (saved()) { <p class="text-sm" style="color:#2E7D5B" role="status">Saved.</p> }

        <button type="submit" [disabled]="busy() || !loaded()"
          class="h-10 rounded-lg px-5 text-sm font-semibold text-white disabled:opacity-60" style="background:#2E7D5B">
          {{ busy() ? 'Saving…' : 'Save changes' }}
        </button>
      </form>
    </div>
  `,
})
export class SettingsPage implements OnInit {
  private http = inject(HttpClient);
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    currency: ['ZAR' as 'ZAR' | 'USD'],
    reminders_enabled: [true],
  });
  loaded = signal(false);
  busy = signal(false);
  saved = signal(false);
  error = signal('');

  async ngOnInit() {
    try {
      const org = await firstValueFrom(this.http.get<Org>(`${API_URL}/auth/organization/`));
      this.form.patchValue(org);
      this.loaded.set(true);
    } catch {
      this.error.set('Could not load settings. Check your connection.');
    }
  }

  async save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.saved.set(false);
    try {
      const org = await firstValueFrom(this.http.patch<Org>(`${API_URL}/auth/organization/`, this.form.getRawValue()));
      setCurrency(org.currency);
      await this.auth.loadMe();
      this.saved.set(true);
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.error.set(err.status === 403 ? 'Only owners and managers can change settings.' : 'Could not save. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }
}