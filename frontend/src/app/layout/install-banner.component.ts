import { Component, inject } from '@angular/core';
import { PwaInstallService } from '../core/pwa-install.service';
import { IconComponent } from '../shared/ui/icon.component';

@Component({
  selector: 'app-install-banner',
  imports: [IconComponent],
  template: `
    @if (pwa.show()) {
      <div role="region" aria-label="Install DriveBase"
           class="slide-up fixed inset-x-4 bottom-4 z-40 mx-auto max-w-md rounded-2xl border border-line bg-card p-4 shadow-2xl lg:left-auto lg:right-6 lg:mx-0">
        <div class="flex items-start gap-3">
          <img src="icons/icon-96x96.png" alt="" class="size-12 shrink-0 rounded-xl" />
          <div class="min-w-0 flex-1">
            <div class="font-medium">Install DriveBase</div>
            <p class="mt-0.5 text-sm text-muted">
              @switch (pwa.mode()) {
                @case ('ios') { Tap the <b>Share</b> button, then <b>Add to Home Screen</b>. }
                @case ('safari') { In Safari, choose <b>File</b>, then <b>Add to Dock</b>. }
                @default { Open it from your home screen or desktop, and keep working offline. }
              }
            </p>
            <div class="mt-3 flex items-center gap-3">
              @if (pwa.mode() === 'prompt') {
                <button type="button" (click)="pwa.install()"
                        class="inline-flex items-center gap-2 rounded-[12px] bg-moss px-4 py-2 text-sm font-medium text-white">
                  <app-icon name="install" [size]="16" /> Install
                </button>
                <button type="button" (click)="pwa.dismiss()" class="text-sm text-muted hover:underline">Not now</button>
              } @else {
                <button type="button" (click)="pwa.dismiss()"
                        class="rounded-[12px] border border-line px-4 py-2 text-sm font-medium">Got it</button>
              }
            </div>
          </div>
          <button type="button" (click)="pwa.dismiss()" aria-label="Dismiss" class="text-muted hover:text-text">
            <app-icon name="close" [size]="18" />
          </button>
        </div>
      </div>
    }
  `,
})
export class InstallBannerComponent {
  pwa = inject(PwaInstallService);
}
