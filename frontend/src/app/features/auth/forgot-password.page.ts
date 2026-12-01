import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayoutComponent],
  template: `
    <app-auth-layout>
      <h1 class="font-display text-5xl">Forgot password?</h1>

      @if (sent()) {
        <p class="mt-2 text-muted">
          If that email has an account, a reset link is on its way. It works for one hour.
          Check your spam folder if it does not show up.
        </p>
        <a routerLink="/login" class="mt-8 inline-block font-medium text-moss underline-offset-2 hover:underline">Back to sign in</a>
      } @else {
        <p class="mt-2 text-muted">Enter your email and we'll send you a link to choose a new one.</p>

        <form [formGroup]="form" (ngSubmit)="submit()" class="mt-8 flex flex-col gap-5">
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">EMAIL</span>
            <input type="email" formControlName="email" autocomplete="email"
                   class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          </label>

          @if (error()) {
            <div role="alert" class="rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
          }

          <button type="submit" [disabled]="busy() || form.invalid"
                  class="min-h-12 rounded-[14px] bg-moss text-base font-medium text-white disabled:opacity-50">
            {{ busy() ? 'Sending…' : 'Send reset link' }}
          </button>
        </form>

        <p class="mt-8 text-sm text-muted">
          Remembered it? <a routerLink="/login" class="font-medium text-moss underline-offset-2 hover:underline">Sign in</a>
        </p>
      }
    </app-auth-layout>
  `,
})
export class ForgotPasswordPage {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);

  busy = signal(false);
  sent = signal(false);
  error = signal('');
  form = this.fb.nonNullable.group({ email: ['', [Validators.required, Validators.email]] });

  async submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.forgotPassword(this.form.getRawValue().email.trim().toLowerCase());
      this.sent.set(true);
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.error.set(
        err.status === 429 ? 'Too many attempts. Wait a minute and try again.'
        : err.status === 0 ? "Can't reach the server. Check your connection."
        : 'Something went wrong. Try again.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
