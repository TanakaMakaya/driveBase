import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { Driver, DriverService } from './driver.service';

@Component({
  selector: 'app-drivers',
  imports: [ReactiveFormsModule, IconComponent, ConfirmDialogComponent],
  template: `
    <header class="flex flex-wrap items-end justify-between gap-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">FLEET</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Drivers</h1>
        <p class="mt-3.5 max-w-xl text-lg text-muted">
          The people behind the wheel. They don't log in. Assign them to trucks and note them on fuel fills.
        </p>
      </div>
      <button type="button" (click)="open(null)" class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Add driver</button>
    </header>

    <section class="mt-8 overflow-hidden rounded-3xl border border-line bg-card">
      @if (!svc.items().length) {
        <div class="p-14 text-center">
          <div class="font-display text-4xl">No drivers yet</div>
          <p class="mx-auto mt-3 max-w-sm text-muted">Add your drivers, then assign each one to a truck from the vehicle page.</p>
        </div>
      }
      @for (d of svc.items(); track d.id) {
        <div class="flex items-center gap-5 border-b border-line px-8 py-5 last:border-b-0">
          <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted"><app-icon name="driver" /></div>
          <div class="min-w-0 flex-1">
            <div class="text-lg">{{ d.name }}</div>
            <div class="mt-0.5 text-sm text-muted">
              {{ d.phone || 'No phone number' }} · {{ d.vehicle_count }} {{ d.vehicle_count === 1 ? 'truck' : 'trucks' }}
            </div>
          </div>
          <button type="button" (click)="open(d)" aria-label="Edit driver" title="Edit driver"
                  class="grid size-10 place-items-center rounded-xl text-muted hover:bg-line/50 hover:text-text"><app-icon name="edit" [size]="18" /></button>
          <button type="button" (click)="ask(d)" aria-label="Remove driver" title="Remove driver"
                  class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
        </div>
      }
    </section>

    @if (modal()) {
      <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="modal.set(false)">
        <form [formGroup]="form" (ngSubmit)="save()" (click)="$event.stopPropagation()" role="dialog"
              class="w-full max-w-120 rounded-3xl border border-line bg-card p-8 shadow-2xl">
          <div class="flex items-start justify-between">
            <h2 class="font-display text-4xl">{{ editing() ? 'Edit driver' : 'Add driver' }}</h2>
            <button type="button" (click)="modal.set(false)" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
          </div>
          <div class="mt-6 flex flex-col gap-5">
            <label class="flex flex-col gap-2">
              <span class="text-xs font-medium tracking-[.14em] text-muted">NAME</span>
              <input formControlName="name" placeholder="Sipho Mokoena" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            </label>
            <label class="flex flex-col gap-2">
              <span class="text-xs font-medium tracking-[.14em] text-muted">PHONE (OPTIONAL)</span>
              <input formControlName="phone" inputmode="tel" placeholder="082 555 0101" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            </label>
          </div>
          @if (error()) { <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div> }
          <div class="mt-8 flex justify-end gap-3">
            <button type="button" (click)="modal.set(false)" class="rounded-[14px] border border-line px-6 py-3 font-medium">Cancel</button>
            <button type="submit" [disabled]="busy() || form.invalid" class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
              {{ busy() ? 'Saving…' : 'Save' }}
            </button>
          </div>
        </form>
      </div>
    }
    @if (pending(); as d) {
      <app-confirm-dialog [title]="'Remove ' + d.name + '?'"
        message="Their fuel history stays, and any truck they were assigned to becomes unassigned."
        confirmLabel="Remove" [busy]="removing()" [error]="removeError()"
        (confirmed)="confirmRemove()" (cancelled)="pending.set(null)" />
    }
  `,
})
export class DriversPage implements OnInit {
  svc = inject(DriverService);
  private fb = inject(FormBuilder);

  modal = signal(false);
  editing = signal<Driver | null>(null);
  pending = signal<Driver | null>(null);
  removing = signal(false);
  removeError = signal('');
  busy = signal(false);
  error = signal('');
  form = this.fb.nonNullable.group({ name: ['', Validators.required], phone: [''] });

  ngOnInit() { this.svc.load().catch(() => {}); }

  @HostListener('document:keydown.escape')
  esc() { this.modal.set(false); }

  open(d: Driver | null) {
    this.editing.set(d);
    this.error.set('');
    this.form.reset({ name: d?.name ?? '', phone: d?.phone ?? '' });
    this.modal.set(true);
  }

  async save() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    const v = { name: this.form.controls.name.value.trim(), phone: this.form.controls.phone.value.trim() };
    try {
      const d = this.editing();
      if (d) await this.svc.update(d.id, v); else await this.svc.create(v);
      this.modal.set(false);
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.error.set(err.status === 0 ? "You're offline. Try again when you're back online." : err.error?.name?.[0] ?? err.error?.detail ?? 'Something went wrong.');
    } finally {
      this.busy.set(false);
    }
  }

  ask(d: Driver) {
    this.removeError.set('');
    this.pending.set(d);
  }

  async confirmRemove() {
    const d = this.pending();
    if (!d) return;
    this.removing.set(true);
    try {
      await this.svc.remove(d.id);
      this.pending.set(null);
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.removeError.set(
        err.status === 403 ? 'Only owners and managers can remove drivers.'
          : err.status === 0 ? "You're offline. Try again when you're back online."
          : 'Could not remove. Try again.',
      );
    } finally {
      this.removing.set(false);
    }
  }
}