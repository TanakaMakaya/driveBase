import { Component, HostListener, input, output } from '@angular/core';

/** Small "are you sure?" dialog for deletes. */
@Component({
  selector: 'app-confirm-dialog',
  template: `
    <div class="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4" (click)="cancelled.emit()">
      <div role="alertdialog" [attr.aria-label]="title()" (click)="$event.stopPropagation()"
           class="w-full max-w-[440px] rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <h2 class="font-display text-3xl leading-tight">{{ title() }}</h2>
        <p class="mt-3 text-muted">{{ message() }}</p>
        @if (error()) {
          <div role="alert" class="mt-4 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }
        <div class="mt-7 flex justify-end gap-3">
          <button type="button" (click)="cancelled.emit()" [disabled]="busy()"
                  class="rounded-[14px] border border-line px-5 py-3 font-medium disabled:opacity-50">Cancel</button>
          <button type="button" (click)="confirmed.emit()" [disabled]="busy()"
                  class="rounded-[14px] bg-over-fg px-5 py-3 font-medium text-white disabled:opacity-50">
            {{ busy() ? 'Deleting…' : confirmLabel() }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class ConfirmDialogComponent {
  title = input.required<string>();
  message = input('');
  confirmLabel = input('Delete');
  busy = input(false);
  error = input('');
  confirmed = output<void>();
  cancelled = output<void>();

  @HostListener('document:keydown.escape')
  esc() { this.cancelled.emit(); }
}
