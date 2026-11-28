import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ThemeService } from '../core/theme.service';
import { IconComponent } from '../shared/ui/icon.component';

interface NavItem { label: string; icon: string; link: string; }
interface NavGroup { title: string; items: NavItem[]; }

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  template: `
    <div class="flex min-h-screen">
      <nav class="hidden lg:flex w-[280px] shrink-0 flex-col gap-7 bg-sidebar text-[#a9a79f] px-6 pt-9 pb-6">
        <img src="brand/logo-compact-dark.png" alt="DriveBase" class="w-[196px] px-2" />

        <div class="flex items-center gap-3 rounded-2xl border border-white/10 px-3.5 py-3">
          <div class="size-10 rounded-[10px] bg-moss text-white grid place-items-center font-semibold">MH</div>
          <div class="min-w-0">
            <div class="text-[15px] font-medium text-cream">Makaya Haulage</div>
            <div class="text-[13px]">Fleet plan · trial 11 days left</div>
          </div>
        </div>

        @for (g of groups; track g.title) {
          <div class="flex flex-col gap-1.5">
            <div class="px-2 pb-1.5 text-xs tracking-[.2em]">{{ g.title }}</div>
            @for (i of g.items; track i.link) {
              <a [routerLink]="i.link" routerLinkActive="!bg-white/10 !text-cream"
                 class="flex items-center gap-3.5 rounded-xl px-3.5 py-3 text-base hover:text-cream">
                <app-icon [name]="i.icon" />
                <span class="flex-1">{{ i.label }}</span>
              </a>
            }
          </div>
        }

        <div class="mt-auto flex items-center gap-3.5 border-t border-white/10 px-2 pt-5">
          <div class="size-11 rounded-full bg-white/10 text-cream grid place-items-center text-sm font-medium">TM</div>
          <div><div class="text-base text-cream">Tanaka Makaya</div><div class="text-sm">Owner</div></div>
        </div>
      </nav>

      <main class="min-w-0 flex-1 px-5 py-6 lg:px-16 lg:py-14">
        <div class="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-2.5 text-sm text-muted">
            <span class="text-moss"><app-icon name="sync" [size]="16" /></span>
            Synced just now · works offline
          </div>
          <div class="flex items-center gap-3">
            <div class="hidden md:flex h-11 min-w-[220px] items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 text-sm text-muted">
              <app-icon name="search" [size]="16" />
              <span class="flex-1">Search vehicles</span>
              <span class="rounded-md border border-line px-1.5 py-0.5 font-mono text-xs">Ctrl K</span>
            </div>

            <button type="button" (click)="theme.toggle()" [attr.aria-label]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'"
                    class="flex gap-0.5 rounded-xl bg-line/60 p-[5px]">
              <span class="grid h-[34px] w-[38px] place-items-center rounded-[9px]"
                    [class]="!theme.isDark() ? 'bg-card shadow-sm text-text' : 'text-muted'"><app-icon name="sun" [size]="18" /></span>
              <span class="grid h-[34px] w-[38px] place-items-center rounded-[9px]"
                    [class]="theme.isDark() ? 'bg-card shadow-sm text-text' : 'text-muted'"><app-icon name="moon" [size]="18" /></span>
            </button>

            <button type="button" aria-label="Notifications"
                    class="relative grid size-11 place-items-center rounded-xl border border-line bg-card">
              <app-icon name="bell" />
              <span class="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#9a2f1f] px-1 text-xs font-semibold text-white">4</span>
            </button>
          </div>
        </div>
        <router-outlet />
      </main>
    </div>
  `,
})
export class ShellComponent {
  theme = inject(ThemeService);
  groups: NavGroup[] = [
    { title: 'OVERVIEW', items: [{ label: 'Dashboard', icon: 'dash', link: '/dashboard' }] },
    { title: 'FLEET', items: [
      { label: 'Vehicles', icon: 'veh', link: '/vehicles' },
      { label: 'Team', icon: 'team', link: '/team' } ] },
    { title: 'COSTS', items: [
      { label: 'Fuel log', icon: 'fuel', link: '/fuel' },
      { label: 'Services', icon: 'svc', link: '/services' } ] },
    { title: 'COMPLIANCE', items: [{ label: 'Document vault', icon: 'doc', link: '/documents' }] },
    { title: 'INSIGHT', items: [{ label: 'Reports', icon: 'rep', link: '/reports' }] },
    { title: 'ACCOUNT', items: [{ label: 'Settings', icon: 'gear', link: '/settings' }] },
  ];
}