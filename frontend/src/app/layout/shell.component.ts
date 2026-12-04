import { Component, HostListener, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { NotificationService } from '../core/notification.service';
import { PwaInstallService } from '../core/pwa-install.service';
import { ThemeMode, ThemeService } from '../core/theme.service';
import { DriverService } from '../features/drivers/driver.service';
import { FuelService } from '../features/fuel/fuel.service';
import { TripService } from '../features/trips/trip.service';
import { VehicleService } from '../features/vehicles/vehicle.service';
import { IconComponent } from '../shared/ui/icon.component';
import { InstallBannerComponent } from './install-banner.component';
import { NotificationsPanelComponent } from './notifications-panel.component';

interface NavItem { label: string; icon: string; link: string; }
interface NavGroup { title: string; items: NavItem[]; }

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgTemplateOutlet, IconComponent, NotificationsPanelComponent, InstallBannerComponent],
  template: `
    <!-- sidebar content, used by the desktop sidebar and the mobile drawer -->
    <ng-template #navBody>
      <img src="brand/logo-compact-dark.png" alt="DriveBase" class="w-[176px] px-2" />

      <div class="mt-5 flex items-center gap-3 rounded-2xl border border-white/10 px-3 py-2.5">
        <div class="grid size-9 shrink-0 place-items-center rounded-[10px] bg-moss text-sm font-semibold text-white">{{ auth.orgInitials() }}</div>
        <div class="min-w-0">
          <div class="truncate text-[15px] font-medium text-cream">{{ auth.orgName() }}</div>
          <div class="truncate text-xs">
            {{ auth.membership()?.subscription?.plan?.name }} plan
            @if (auth.trialDaysLeft() !== null) { · {{ auth.trialDaysLeft() }} days trial }
          </div>
        </div>
      </div>

      <div class="mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3">
        @for (g of groups; track g.title) {
          <div class="flex flex-col gap-0.5">
            <div class="px-2 pb-1 text-[11px] tracking-[.2em]">{{ g.title }}</div>
            @for (i of g.items; track i.link) {
              <a [routerLink]="i.link" routerLinkActive="!bg-white/10 !text-cream"
                 class="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] hover:text-cream">
                <app-icon [name]="i.icon" [size]="18" />
                <span class="flex-1">{{ i.label }}</span>
              </a>
            }
          </div>
        }
      </div>

      <!-- account row pinned to the bottom -->
      <div class="relative border-t border-white/10 py-3">
        @if (menuOpen()) {
          <button type="button" class="fixed inset-0 z-40 cursor-default" aria-label="Close menu" (click)="menuOpen.set(false)"></button>
          <div role="menu" class="absolute bottom-[68px] left-0 right-0 z-50 overflow-hidden rounded-2xl border border-white/10 bg-[#101314] text-sm text-cream shadow-2xl">
            <div class="flex items-center justify-between px-4 py-3.5">
              <div class="min-w-0">
                <div class="truncate font-medium">{{ auth.fullName() }}</div>
                <div class="truncate text-xs text-[#98a09b]">{{ auth.user()?.email }}</div>
              </div>
              <a routerLink="/settings" (click)="menuOpen.set(false)" aria-label="Settings" class="text-[#98a09b] hover:text-cream"><app-icon name="gear" [size]="18" /></a>
            </div>
            <div class="border-t border-white/10 py-1.5">
              <a routerLink="/settings" (click)="menuOpen.set(false)" class="flex items-center justify-between px-4 py-2.5 hover:bg-white/5">Settings <app-icon name="gear" [size]="16" /></a>
              <a routerLink="/team" (click)="menuOpen.set(false)" class="flex items-center justify-between px-4 py-2.5 hover:bg-white/5">Team <app-icon name="team" [size]="16" /></a>
              <div class="flex items-center justify-between px-4 py-2">
                <span>Theme</span>
                <div class="flex gap-0.5 rounded-full border border-white/10 p-0.5">
                  @for (t of themes; track t.mode) {
                    <button type="button" (click)="theme.setMode(t.mode)" [attr.aria-label]="t.label"
                            class="grid size-7 place-items-center rounded-full"
                            [class]="theme.mode() === t.mode ? 'bg-white/15 text-cream' : 'text-[#98a09b]'">
                      <app-icon [name]="t.icon" [size]="15" />
                    </button>
                  }
                </div>
              </div>
              @if (pwa.mode() === 'prompt') {
                <button type="button" (click)="installApp()" class="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-white/5">Install app <app-icon name="install" [size]="16" /></button>
              }
              <a routerLink="/help" (click)="menuOpen.set(false)" class="flex items-center justify-between px-4 py-2.5 hover:bg-white/5">Help &amp; feedback <app-icon name="help" [size]="16" /></a>
              <button type="button" (click)="logout()" class="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-white/5">Log out <app-icon name="logout" [size]="16" /></button>
            </div>
            <div class="px-3 pb-3"><button type="button" class="w-full rounded-lg bg-moss py-2.5 text-sm font-medium text-white">Choose a plan</button></div>
            <div class="flex items-center justify-between border-t border-white/10 bg-black/20 px-4 py-3 text-moss-tint">
              <span>Synced · working offline</span><span class="size-2 rounded-full bg-moss-tint"></span>
            </div>
          </div>
        }
        <div class="flex items-center gap-3 px-1">
          <div class="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-medium text-cream">{{ auth.initials() }}</div>
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm text-cream">{{ auth.fullName() }}</div>
            <div class="truncate text-xs">{{ auth.user()?.email }}</div>
          </div>
          <button type="button" (click)="menuOpen.set(!menuOpen())" aria-label="Account menu" aria-haspopup="menu"
                  [attr.aria-expanded]="menuOpen()"
                  class="grid size-9 shrink-0 place-items-center rounded-full border border-white/15 text-cream hover:bg-white/10">
            <app-icon name="dots" [size]="18" />
          </button>
        </div>
      </div>
    </ng-template>

    <div class="flex min-h-screen">
      <!-- desktop sidebar -->
      <nav class="sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col bg-sidebar px-4 pt-7 text-[#a9a79f] lg:flex">
        <ng-container [ngTemplateOutlet]="navBody" />
      </nav>

      <!-- mobile drawer -->
      @if (drawerOpen()) {
        <button type="button" class="fixed inset-0 z-40 cursor-default bg-black/50 lg:hidden" aria-label="Close menu" (click)="drawerOpen.set(false)"></button>
        <nav class="fixed inset-y-0 left-0 z-50 flex w-[288px] max-w-[85vw] flex-col bg-sidebar px-4 pt-7 text-[#a9a79f] shadow-2xl lg:hidden"
             role="dialog" aria-modal="true" aria-label="Main menu">
          <button type="button" (click)="drawerOpen.set(false)" aria-label="Close menu"
                  class="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-cream hover:bg-white/10">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
          <ng-container [ngTemplateOutlet]="navBody" />
        </nav>
      }

      <main class="min-w-0 flex-1 px-5 py-6 lg:px-16 lg:py-14">
        <div class="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-2.5 text-sm text-muted">
            <button type="button" (click)="drawerOpen.set(true)" aria-label="Open menu" aria-haspopup="dialog"
                    class="grid size-11 place-items-center rounded-xl border border-line bg-card text-text lg:hidden">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
            </button>
            <span class="text-moss"><app-icon name="sync" [size]="16" /></span>
            Synced just now · works offline
          </div>
          <div class="flex items-center gap-3">
            <div class="hidden h-11 min-w-[220px] items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 text-sm text-muted md:flex">
              <app-icon name="search" [size]="16" />
              <span class="flex-1">Search vehicles</span>
              <span class="rounded-md border border-line px-1.5 py-0.5 font-mono text-xs">Ctrl K</span>
            </div>
            <button type="button" (click)="theme.toggle()" [attr.aria-label]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
                    class="flex gap-0.5 rounded-xl bg-line/60 p-[5px]">
              <span class="grid h-[34px] w-[38px] place-items-center rounded-[9px]" [class]="!theme.isDark() ? 'bg-card text-text shadow-sm' : 'text-muted'"><app-icon name="sun" [size]="18" /></span>
              <span class="grid h-[34px] w-[38px] place-items-center rounded-[9px]" [class]="theme.isDark() ? 'bg-card text-text shadow-sm' : 'text-muted'"><app-icon name="moon" [size]="18" /></span>
            </button>
            <button type="button" (click)="notify.open.set(true)" aria-haspopup="dialog"
                    [attr.aria-label]="notify.badge() ? 'Notifications, ' + notify.badge() + ' to look at' : 'Notifications'"
                    class="relative grid size-11 place-items-center rounded-xl border border-line bg-card">
              <app-icon name="bell" />
              @if (notify.badge()) {
                <span class="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#9a2f1f] px-1 text-xs font-semibold text-white">{{ notify.badge() > 9 ? '9+' : notify.badge() }}</span>
              }
            </button>
          </div>
        </div>
        <router-outlet />
      </main>
    </div>
    <app-notifications-panel />
    <app-install-banner />
  `,
})
export class ShellComponent implements OnInit, OnDestroy {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  notify = inject(NotificationService);
  pwa = inject(PwaInstallService);
  private vehicles = inject(VehicleService);
  private drivers = inject(DriverService);
  private fuel = inject(FuelService);
  private trips = inject(TripService);
  menuOpen = signal(false);
  drawerOpen = signal(false);

  themes: { mode: ThemeMode; icon: string; label: string }[] = [
    { mode: 'system', icon: 'monitor', label: 'Match device' },
    { mode: 'light', icon: 'sun', label: 'Light' },
    { mode: 'dark', icon: 'moon', label: 'Dark' },
  ];

  groups: NavGroup[] = [
    { title: 'OVERVIEW', items: [{ label: 'Dashboard', icon: 'dash', link: '/dashboard' }] },
    { title: 'FLEET', items: [
      { label: 'Vehicles', icon: 'veh', link: '/vehicles' },
      { label: 'Drivers', icon: 'driver', link: '/drivers' },
      { label: 'Team', icon: 'team', link: '/team' } ] },
    { title: 'OPERATIONS', items: [
      { label: 'Trips', icon: 'route', link: '/trips' } ] },
    { title: 'COSTS', items: [
      { label: 'Fuel log', icon: 'fuel', link: '/fuel' },
      { label: 'Services', icon: 'svc', link: '/services' } ] },
    { title: 'COMPLIANCE', items: [{ label: 'Document vault', icon: 'doc', link: '/documents' }] },
    { title: 'INSIGHT', items: [{ label: 'Reports', icon: 'rep', link: '/reports' }] },
  ];

  constructor() {
    // close the mobile drawer (and account menu) after navigating
    inject(Router).events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => { this.drawerOpen.set(false); this.menuOpen.set(false); });
  }

  ngOnInit() {
    this.notify.start();
    // warm the core lists in the background once the first screen has had its turn,
    // so Trips, Fuel and Drivers open with data already there. Documents and history stay on demand.
    setTimeout(() => {
      const warm: { loaded(): boolean; load(): Promise<unknown> }[] = [this.vehicles, this.drivers, this.fuel, this.trips];
      for (const s of warm) if (!s.loaded()) s.load().catch(() => {});
    }, 1200);
  }
  ngOnDestroy() { this.notify.stop(); }

  @HostListener('document:keydown.escape')
  closeMenu() { this.menuOpen.set(false); this.drawerOpen.set(false); }

  installApp() {
    this.menuOpen.set(false);
    this.pwa.install();
  }

  logout() {
    this.menuOpen.set(false);
    this.drawerOpen.set(false);
    this.notify.stop();
    this.auth.logout();
  }
}
