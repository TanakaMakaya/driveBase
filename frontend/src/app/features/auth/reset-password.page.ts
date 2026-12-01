import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayoutComponent],
  template: `
    <app-auth-layout>
      <h1 class="font-display text-5xl">New password</h1>

      @if (done()) {
        <p class="mt-2 text-muted">Your password has been updated.</p>
        <a routerLink="/login" class="mt-8 flex min-h-12 items-center justify-center rounded-[14px] bg-moss text-base font-medium text-white">Sign in</a>
      } @else if (!uid || !token) {
        <p class="mt-2 text-muted">This reset link is incomplete. Ask for a new one.</p>
        <a routerLink="/forgot-password" class="mt-8 inline-block font-medium text-moss underline-offset-2 hover:underline">Send a new link</a>
      } @else {
        <p class="mt-2 text-muted">Choose a password with at least 8 characters.</p>

        <form [formGroup]="form" (ngSubmit)="submit()" class="mt-8 flex flex-col gap-5">
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">NEW PASSWORD</span>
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

          @if (error()) {
            <div role="alert" class="rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">
              {{ error() }}
              @if (expired()) { <a routerLink="/forgot-password" class="ml-1 font-medium underline">Get a new link</a> }
            </div>
          }

          <button type="submit" [disabled]="busy() || form.invalid"
                  class="min-h-12 rounded-[14px] bg-moss text-base font-medium text-white disabled:opacity-50">
            {{ busy() ? 'Saving…' : 'Update password' }}
          </button>
        </form>
      }
    </app-auth-layout>
  `,
})
export class ResetPasswordPage {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);

  readonly uid = this.route.snapshot.queryParamMap.get('uid') ?? '';
  readonly token = this.route.snapshot.queryParamMap.get('token') ?? '';

  busy = signal(false);
  done = signal(false);
  expired = signal(false);
  error = signal('');
  private serverErrors = signal<Record<string, string[]>>({});

  form = this.fb.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8)]],
    password_confirm: ['', Validators.required],
  });

  fe(field: string) { return this.serverErrors()[field]?.[0] ?? ''; }

  async submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.expired.set(false);
    this.serverErrors.set({});
    try {
      await this.auth.resetPassword({ uid: this.uid, token: this.token, ...this.form.getRawValue() });
      this.done.set(true);
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && err.error && typeof err.error === 'object') {
        if (err.error.detail) {
          this.error.set(err.error.detail);
          this.expired.set(true);
        } else {
          const map: Record<string, string[]> = {};
          for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
          this.serverErrors.set(map);
        }
      } else {
        this.error.set(
          err.status === 429 ? 'Too many attempts. Wait a minute and try again.'
          : err.status === 0 ? "Can't reach the server. Check your connection."
          : 'Something went wrong. Try again.',
        );
      }
    } finally {
      this.busy.set(false);
    }
  }
}
