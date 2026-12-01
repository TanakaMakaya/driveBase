import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnInit, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { GOOGLE_CLIENT_ID } from '../../core/config';
import { WelcomeOverlayComponent, welcomePause } from '../../shared/ui/welcome-overlay.component';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const google: any;

/**
 * "Continue with Google". Existing accounts sign straight in. A new Google user
 * is asked for a company name (and to accept the terms) in a small dialog first.
 * Renders nothing until GOOGLE_CLIENT_ID is set in core/config.ts.
 */
@Component({
  selector: 'app-google-signin',
  imports: [ReactiveFormsModule, WelcomeOverlayComponent],
  template: `
    @if (enabled && available()) {
      <div class="mt-6">
        @if (lead()) {
          <div #btn class="flex min-h-[44px] justify-center"></div>
          <div class="mt-6 flex items-center gap-3 text-xs tracking-[.14em] text-muted">
            <span class="h-px flex-1 bg-line"></span>OR<span class="h-px flex-1 bg-line"></span>
          </div>
        } @else {
          <div class="flex items-center gap-3 text-xs tracking-[.14em] text-muted">
            <span class="h-px flex-1 bg-line"></span>OR<span class="h-px flex-1 bg-line"></span>
          </div>
          <div #btn class="mt-5 flex min-h-[44px] justify-center"></div>
        }
        @if (error() && !pending()) {
          <div role="alert" class="mt-4 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }
      </div>
    }

    @if (pending(); as p) {
      <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="cancel()">
        <form [formGroup]="form" (ngSubmit)="finish()" (click)="$event.stopPropagation()"
              role="dialog" aria-label="Finish creating your account"
              class="w-full max-w-md rounded-3xl border border-line bg-card p-8 shadow-2xl">
          <h2 class="font-display text-4xl">One last step</h2>
          <p class="mt-2 text-muted">
            Welcome{{ p.first_name ? ', ' + p.first_name : '' }}. Tell us your company name to set up
            your DriveBase account for {{ p.email }}.
          </p>

          <label class="mt-6 flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">COMPANY NAME</span>
            <input formControlName="company_name" autocomplete="organization"
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 text-base" />
          </label>

          <label class="mt-5 flex items-start gap-3 text-sm text-muted">
            <input type="checkbox" formControlName="accept_terms" class="mt-1 size-4 accent-[#2e7d5b]" />
            <span>I accept the terms and conditions</span>
          </label>

          @if (error()) {
            <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
          }

          <div class="mt-8 flex justify-end gap-3">
            <button type="button" (click)="cancel()" class="rounded-[14px] border border-line px-6 py-3 font-medium">Cancel</button>
            <button type="submit" [disabled]="busy() || form.invalid"
                    class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
              {{ busy() ? 'Creating…' : 'Create account' }}
            </button>
          </div>
        </form>
      </div>
    }

    @if (welcome()) { <app-welcome-overlay [title]="welcome()" subtitle="Opening your dashboard…" /> }
  `,
})
export class GoogleSigninComponent implements OnInit {
  private auth = inject(AuthService);
  private router = inject(Router);
  private fb = inject(FormBuilder);

  /** put the Google button above the "OR" line instead of below it */
  lead = input(false);

  readonly enabled = !!GOOGLE_CLIENT_ID;
  available = signal(true);
  busy = signal(false);
  error = signal('');
  welcome = signal('');
  pending = signal<{ email: string; first_name: string } | null>(null);

  private ready = signal(false);
  private btn = viewChild<ElementRef<HTMLElement>>('btn');
  private credential = '';

  form = this.fb.nonNullable.group({
    company_name: ['', Validators.required],
    accept_terms: [false, Validators.requiredTrue],
  });

  constructor() {
    // (re)draw Google's button whenever its container exists and the script is ready
    effect(() => {
      const el = this.btn()?.nativeElement;
      if (el && this.ready()) {
        google.accounts.id.renderButton(el, {
          type: 'standard', theme: 'outline', size: 'large', text: 'continue_with',
          shape: 'rectangular', width: Math.min(400, el.clientWidth || 360),
        });
      }
    });
  }

  ngOnInit() {
    if (!this.enabled) return;
    this.loadScript()
      .then(() => {
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (r: { credential: string }) => this.onCredential(r.credential),
        });
        this.ready.set(true);
      })
      .catch(() => this.available.set(false)); // offline or blocked: just hide the button
  }

  private loadScript(): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any).google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('gsi'));
      document.head.appendChild(s);
    });
  }

  private async onCredential(credential: string) {
    this.credential = credential;
    this.error.set('');
    try {
      const r = await this.auth.googleSignIn(credential);
      if (r.needs_company) {
        this.pending.set({ email: r.email ?? '', first_name: r.first_name ?? '' });
      } else {
        const first = r.user?.first_name;
        this.welcome.set(first ? `Welcome back, ${first}` : 'Welcome back');
        await welcomePause();
        await this.router.navigateByUrl('/dashboard');
      }
    } catch (e) {
      this.error.set(this.message(e));
    }
  }

  async finish() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const v = this.form.getRawValue();
      await this.auth.googleSignIn(this.credential, { company_name: v.company_name.trim(), accept_terms: v.accept_terms });
      this.pending.set(null);
      this.welcome.set('Welcome to DriveBase');
      await welcomePause();
      await this.router.navigateByUrl('/dashboard');
    } catch (e) {
      this.error.set(this.message(e));
    } finally {
      this.busy.set(false);
    }
  }

  cancel() {
    this.pending.set(null);
    this.error.set('');
  }

  private message(e: unknown) {
    const err = e as HttpErrorResponse;
    if (err.status === 0) return "Can't reach the server. Check your connection.";
    if (err.status === 429) return 'Too many attempts. Wait a minute and try again.';
    if (err.status === 503) return 'Google sign-in is not set up yet.';
    if (err.status === 400) {
      const d = err.error;
      return d?.detail ?? d?.accept_terms?.[0] ?? d?.company_name?.[0] ?? 'Google sign-in failed. Try again.';
    }
    return 'Something went wrong. Try again.';
  }
}
