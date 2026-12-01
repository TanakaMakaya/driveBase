import { Injectable, computed, signal } from '@angular/core';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Not a "db-" key on purpose: it must survive logout, or the banner would nag after every sign-in.
const DISMISS_KEY = 'pwa-install-dismissed';
const SNOOZE_DAYS = 14;

/**
 * Helps people install DriveBase as an app.
 *  - Chrome / Edge / Android: the browser offers a one-tap install, which we trigger from our own button.
 *  - iPhone / iPad: there is no install prompt, so we show how to use Share > Add to Home Screen.
 *  - Safari on Mac: File > Add to Dock.
 * Created at startup (see app.config.ts) so it never misses the browser's one-time install event.
 */
@Injectable({ providedIn: 'root' })
export class PwaInstallService {
  private deferred = signal<BeforeInstallPromptEvent | null>(null);
  private dismissedAt = signal(Number(localStorage.getItem(DISMISS_KEY) ?? 0));
  readonly installed = signal(this.runningAsApp());

  private readonly ua = navigator.userAgent;
  private readonly ios =
    /iPad|iPhone|iPod/.test(this.ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  private readonly safariMac = !this.ios && /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(this.ua);

  /** 'prompt' = one-tap install, 'ios' / 'safari' = show instructions, null = nothing to offer */
  readonly mode = computed<'prompt' | 'ios' | 'safari' | null>(() => {
    if (this.installed()) return null;
    if (this.deferred()) return 'prompt';
    if (this.ios) return 'ios';
    if (this.safariMac) return 'safari';
    return null;
  });
  readonly show = computed(
    () => this.mode() !== null && Date.now() - this.dismissedAt() > SNOOZE_DAYS * 86_400_000,
  );

  constructor() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); // we show our own button instead of the browser's
      this.deferred.set(e as BeforeInstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => {
      this.deferred.set(null);
      this.installed.set(true);
    });
    matchMedia('(display-mode: standalone)').addEventListener('change', () => this.installed.set(this.runningAsApp()));
  }

  async install() {
    const e = this.deferred();
    if (!e) return;
    await e.prompt();
    const choice = await e.userChoice;
    this.deferred.set(null); // a prompt can only be used once
    if (choice.outcome === 'accepted') this.installed.set(true);
    else this.dismiss();
  }

  dismiss() {
    const now = Date.now();
    try { localStorage.setItem(DISMISS_KEY, String(now)); } catch { /* private mode */ }
    this.dismissedAt.set(now);
  }

  private runningAsApp() {
    return (
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  }
}
