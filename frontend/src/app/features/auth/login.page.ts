import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { AuthLayoutComponent } from './auth-layout.component';
import { WelcomeOverlayComponent, welcomePause } from '../../shared/ui/welcome-overlay.component';
import { GoogleSigninComponent } from './google-signin.component';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, AuthLayoutComponent, GoogleSigninComponent, WelcomeOverlayComponent],
  template: `
    <app-auth-layout>
      <h1 class="font-display text-5xl">Welcome back</h1>
      <p class="mt-2 text-muted">Sign in to your fleet dashboard.</p>

      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-8 flex flex-col gap-5">
        <label class="flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">EMAIL</span>
          <input type="email" formControlName="email" autocomplete="email"
                 class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
        </label>
        <label class="flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">PASSWORD</span>
          <input type="password" formControlName="password" autocomplete="current-password"
                 class="min-h-12 rounded-[14px] border border-line bg-card px-3.5 text-base" />
          <a routerLink="/forgot-password" class="self-end text-sm text-muted underline-offset-2 hover:text-moss hover:underline">Forgot password?</a>
        </label>

        @if (error()) {
          <div role="alert" class="rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }

        <button type="submit" [disabled]="busy() || form.invalid"
                class="min-h-12 rounded-[14px] bg-moss text-base font-medium text-white disabled:opacity-50">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>

      <app-google-signin />

      <p class="mt-8 text-sm text-muted">
        New to DriveBase? <a routerLink="/register" class="font-medium text-moss underline-offset-2 hover:underline">Create a company account</a>
      </p>
    </app-auth-layout>

    @if (welcome()) { <app-welcome-overlay [title]="welcome()" subtitle="Opening your dashboard…" /> }
  `,
})
export class LoginPage {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  busy = signal(false);
  error = signal('');
  welcome = signal('');
  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  async submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.login(email.trim().toLowerCase(), password);
      const first = this.auth.user()?.first_name;
      this.welcome.set(first ? `Welcome back, ${first}` : 'Welcome back');
      await welcomePause();
      await this.router.navigateByUrl('/dashboard');
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.error.set(
        err.status === 401 ? 'Wrong email or password.'
        : err.status === 429 ? 'Too many attempts. Wait a minute and try again.'
        : err.status === 0 ? "Can't reach the server. Check your connection."
        : 'Something went wrong. Try again.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}