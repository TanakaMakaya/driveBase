import { Injectable, signal, effect } from '@angular/core';

export type ThemeMode = 'light' | 'dark' | 'system';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private mq = window.matchMedia('(prefers-color-scheme: dark)');
  readonly mode = signal<ThemeMode>(
    (localStorage.getItem('db-theme') as ThemeMode) || 'system',
  );
  readonly isDark = signal(false);

  constructor() {
    effect(() => {
      localStorage.setItem('db-theme', this.mode());
      this.apply();
    });
    this.mq.addEventListener('change', () => this.apply());
  }

  private apply() {
    const dark =
      this.mode() === 'dark' || (this.mode() === 'system' && this.mq.matches);
    this.isDark.set(dark);
    document.documentElement.classList.toggle('dark', dark);
  }

  setMode(m: ThemeMode) {
    this.mode.set(m);
  }

  toggle() {
    this.setMode(this.isDark() ? 'light' : 'dark');
  }
}