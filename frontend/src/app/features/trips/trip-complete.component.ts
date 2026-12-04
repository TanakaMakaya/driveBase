import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Trip, TripService } from './trip.service';

/** Small dialog to finish a trip: the closing odometer reading (and the tonnage actually delivered). */
@Component({
  selector: 'app-trip-complete',
  imports: [ReactiveFormsModule],
  template: `
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="submit()" (click)="$event.stopPropagation()" role="dialog" aria-label="Complete trip"
            class="w-full max-w-[460px] rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <h2 class="font-display text-3xl leading-tight">Complete trip</h2>
        <p class="mt-2 text-muted">
          <span class="font-mono">{{ trip().vehicle_reg }}</span> · {{ trip().origin }} → {{ trip().destination }}
        </p>

        <label class="mt-6 flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">CLOSING ODOMETER (KM)</span>
          <input formControlName="odometer_end" inputmode="numeric" [placeholder]="'' + trip().odometer_start" autofocus
                 class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono text-lg" />
          <span class="text-xs text-muted">Started at {{ trip().odometer_start.toLocaleString('en-ZA') }} km</span>
          @if (low()) { <span class="text-sm text-over-fg">Can't be lower than the starting reading.</span> }
        </label>

        <label class="mt-5 flex flex-col gap-2">
          <span class="text-xs font-medium tracking-[.14em] text-muted">TONNAGE DELIVERED (T)</span>
          <input formControlName="tonnage" inputmode="decimal" placeholder="Optional"
                 class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
        </label>

        @if (error()) { <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div> }

        <div class="mt-7 flex items-center justify-between gap-3">
          <div class="text-sm text-muted">
            @if (distance() !== null) { <span class="font-mono text-text">{{ distance()!.toLocaleString('en-ZA') }} km</span> driven }
          </div>
          <div class="flex gap-3">
            <button type="button" (click)="closed.emit()" class="rounded-[14px] border border-line px-5 py-3 font-medium">Cancel</button>
            <button type="submit" [disabled]="busy() || form.invalid || low()"
                    class="rounded-[14px] bg-moss px-5 py-3 font-medium text-white disabled:opacity-50">
              {{ busy() ? 'Saving…' : 'Complete' }}
            </button>
          </div>
        </div>
      </form>
    </div>
  `,
})
export class TripCompleteComponent implements OnInit {
  private fb = inject(FormBuilder);
  private svc = inject(TripService);

  trip = input.required<Trip>();
  saved = output<void>();
  closed = output<void>();

  busy = signal(false);
  error = signal('');
  private end = signal('');

  form = this.fb.nonNullable.group({
    odometer_end: ['', [Validators.required, Validators.pattern(/^\d+$/)]],
    tonnage: ['', Validators.pattern(/^\d+([.,]\d{1,2})?$/)],
  });

  low = computed(() => this.end() !== '' && Number(this.end()) < this.trip().odometer_start);
  distance = computed(() => (this.end() === '' || this.low() ? null : Number(this.end()) - this.trip().odometer_start));

  ngOnInit() {
    this.form.patchValue({ tonnage: this.trip().tonnage ?? '' });
    this.form.controls.odometer_end.valueChanges.subscribe((v) => this.end.set(v));
  }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  async submit() {
    if (this.form.invalid || this.low()) return;
    this.busy.set(true);
    this.error.set('');
    const v = this.form.getRawValue();
    try {
      await this.svc.update(this.trip().id, {
        odometer_end: Number(v.odometer_end),
        tonnage: v.tonnage ? v.tonnage.replace(',', '.') : null,
      });
      this.saved.emit();
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.error.set(
        err.status === 403 ? 'Only owners and managers can complete trips.'
          : err.status === 0 ? "You're offline. Try again when you're back online."
          : err.status === 400 ? (Object.values(err.error ?? {}).flat()[0] as string) ?? 'Check the readings.'
          : 'Something went wrong. Try again.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
