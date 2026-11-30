import { Component, HostListener, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../core/notification.service';
import { fmtDate } from '../shared/format';

@Component({
  selector: 'app-notifications-panel',
  imports: [RouterLink],
  template: `
    @if (notify.open()) {
      <div class="fixed inset-0 z-50 bg-black/55" (click)="close()"></div>
      <div role="dialog" aria-label="Notifications"
           class="fixed right-4 top-24 z-50 max-h-[calc(100vh-8rem)] w-[520px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[22px] border border-line bg-card shadow-2xl lg:right-16">
        <div class="flex items-center justify-between px-6 pb-3 pt-6">
          <div>
            <div class="font-display text-3xl">Notifications</div>
            <div class="mt-0.5 text-sm text-muted">
              {{ notify.badge() ? notify.badge() + ' to look at' : 'Nothing needs your attention' }}
            </div>
          </div>
          <button type="button" (click)="close()" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
        </div>

        @if (notify.welcome()) {
          <a routerLink="/help" (click)="close()" class="flex items-start gap-3.5 border-t border-line px-6 py-4 hover:bg-line/30">
            <span class="mt-2 size-2 shrink-0 rounded-full bg-moss"></span>
            <div class="min-w-0 flex-1">
              <div class="text-[15px] font-medium">Welcome to DriveBase</div>
              <div class="mt-0.5 text-[13px] text-muted">Add your first vehicle and follow the short guide to get set up.</div>
            </div>
            <span class="whitespace-nowrap rounded-full bg-moss px-3 py-1 text-xs font-medium text-white">Get started</span>
          </a>
        }

        @if (!notify.badge()) {
          <div class="px-6 pb-10 pt-6 text-center text-muted">All documents are in date. We'll warn you 30 days before anything expires.</div>
        }

        @if (notify.overdue().length) {
          <div class="px-6 pb-2 pt-4 text-xs font-semibold tracking-[.16em] text-muted">OVERDUE</div>
          @for (n of notify.overdue(); track n.id) {
            <a [routerLink]="['/vehicles', n.vehicle]" (click)="close()"
               class="flex items-start gap-3.5 border-t border-line px-6 py-4 hover:bg-line/30">
              <span class="mt-2 size-2 shrink-0 rounded-full bg-over-fg"></span>
              <div class="min-w-0 flex-1">
                <div class="text-[15px] font-medium">{{ n.title }}</div>
                <div class="mt-0.5 text-[13px] text-muted"><span class="font-mono">{{ n.vehicle_reg }}</span> · {{ fmtDate(n.expiry_date) }}</div>
              </div>
              <span class="whitespace-nowrap rounded-full bg-over-bg px-3 py-1 text-xs font-medium text-over-fg">{{ notify.when(n) }}</span>
            </a>
          }
        }

        @if (notify.soon().length) {
          <div class="px-6 pb-2 pt-4 text-xs font-semibold tracking-[.16em] text-muted">DUE SOON</div>
          @for (n of notify.soon(); track n.id) {
            <a [routerLink]="['/vehicles', n.vehicle]" (click)="close()"
               class="flex items-start gap-3.5 border-t border-line px-6 py-4 hover:bg-line/30">
              <span class="mt-2 size-2 shrink-0 rounded-full bg-soon-fg"></span>
              <div class="min-w-0 flex-1">
                <div class="text-[15px] font-medium">{{ n.title }}</div>
                <div class="mt-0.5 text-[13px] text-muted"><span class="font-mono">{{ n.vehicle_reg }}</span> · {{ fmtDate(n.expiry_date) }}</div>
              </div>
              <span class="whitespace-nowrap rounded-full bg-soon-bg px-3 py-1 text-xs font-medium text-soon-fg">{{ notify.when(n) }}</span>
            </a>
          }
        }

        <div class="flex items-center justify-between border-t border-line bg-bg/60 px-6 py-4 text-sm text-muted">
          <span>Alerts clear themselves once a document is renewed.</span>
          <a routerLink="/settings" (click)="close()" class="font-medium text-moss hover:underline">Settings</a>
        </div>
      </div>
    }
  `,
})
export class NotificationsPanelComponent {
  notify = inject(NotificationService);
  fmtDate = fmtDate;

  close() { this.notify.open.set(false); }

  @HostListener('document:keydown.escape')
  esc() { this.close(); }
}