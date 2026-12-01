import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { AuthLayoutComponent } from './auth-layout.component';
import { WelcomeOverlayComponent, welcomePause } from '../../shared/ui/welcome-overlay.component';
import { GoogleSigninComponent } from './google-signin.component';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, AuthLayoutComponent, GoogleSigninComponent, WelcomeOverlayComponent],
  template: `
    <app-auth-layout>
      <h1 class="font-display text-5xl">Create your account</h1>
      <p class="mt-2 text-muted">14 days free. No card needed.</p>

      <app-google-signin [lead]="true" />

      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-8 flex flex-col gap-4">
        <label class="flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">COMPANY NAME</span>
          <input formControlName="company_name" autocomplete="organization"
                 class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          @if (fe('company_name')) { <span class="text-sm text-over-fg">{{ fe('company_name') }}</span> }
        </label>

        <div class="grid grid-cols-2 gap-4">
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">FIRST NAME</span>
            <input formControlName="first_name" autocomplete="given-name"
                   class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">LAST NAME</span>
            <input formControlName="last_name" autocomplete="family-name"
                   class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          </label>
        </div>

        <label class="flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">WORK EMAIL</span>
          <input type="email" formControlName="email" autocomplete="email"
                 class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          @if (fe('email')) { <span class="text-sm text-over-fg">{{ fe('email') }}</span> }
        </label>

        <label class="flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">PASSWORD</span>
          <input type="password" formControlName="password" autocomplete="new-password"
                 class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          @if (fe('password')) { <span class="text-sm text-over-fg">{{ fe('password') }}</span> }
        </label>

        <label class="flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">CONFIRM PASSWORD</span>
          <input type="password" formControlName="password_confirm" autocomplete="new-password"
                 class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          @if (fe('password_confirm')) { <span class="text-sm text-over-fg">{{ fe('password_confirm') }}</span> }
        </label>

        <label class="flex items-start gap-3 text-sm text-muted">
          <input type="checkbox" formControlName="accept_terms" class="mt-1 size-4 accent-[#2e7d5b]" />
          <span>I accept the terms and conditions</span>
        </label>
        @if (fe('accept_terms')) { <span class="text-sm text-over-fg">{{ fe('accept_terms') }}</span> }

        @if (error()) {
          <div role="alert" class="rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }

        <button type="submit" [disabled]="busy() || form.invalid"
                class="min-h-12 rounded-[14px] bg-moss text-base font-medium text-white disabled:opacity-50">
          {{ busy() ? 'Creating account…' : 'Create account' }}
        </button>
      </form>

      <p class="mt-8 text-sm text-muted">
        Already have an account? <a routerLink="/login" class="font-medium text-moss hover:underline">Sign in</a>
      </p>
    </app-auth-layout>

    @if (welcome()) { <app-welcome-overlay title="Welcome to DriveBase" subtitle="Setting up your workspace…" /> }
  `,
})
export class RegisterPage {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  busy = signal(false);
  error = signal('');
  welcome = signal(false);
  private serverErrors = signal<Record<string, string[]>>({});

  form = this.fb.nonNullable.group({
    company_name: ['', Validators.required],
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    password_confirm: ['', Validators.required],
    accept_terms: [false, Validators.requiredTrue],
  });

  fe(field: string) {
    return this.serverErrors()[field]?.[0] ?? '';
  }

  async submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.serverErrors.set({});
    try {
      const v = this.form.getRawValue();
      await this.auth.signup({ ...v, email: v.email.trim().toLowerCase(), company_name: v.company_name.trim() });
      this.welcome.set(true);
      await welcomePause();
      await this.router.navigateByUrl('/help');
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && err.error && typeof err.error === 'object') {
        const map: Record<string, string[]> = {};
        for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
        this.serverErrors.set(map);
        if (map['non_field_errors']) this.error.set(map['non_field_errors'][0]);
      } else {
        this.error.set(err.status === 0 ? "Can't reach the server. Check your connection." : 'Something went wrong. Try again.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}