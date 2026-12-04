import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { DriverService } from '../drivers/driver.service';
import { VehicleService } from '../vehicles/vehicle.service';
import { Trip, TripService } from './trip.service';

@Component({
  selector: 'app-trip-form',
  imports: [ReactiveFormsModule],
  template: `
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="submit()" (click)="$event.stopPropagation()" role="dialog"
            [attr.aria-label]="existing() ? 'Edit trip' : 'Log trip'"
            class="max-h-[92vh] w-full max-w-[680px] overflow-y-auto rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <div class="flex items-start justify-between">
          <h2 class="font-display text-4xl">{{ existing() ? 'Edit trip' : 'Log trip' }}</h2>
          <button type="button" (click)="closed.emit()" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
        </div>

        <div class="mt-6 grid gap-5 sm:grid-cols-2">
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">VEHICLE</span>
            <select formControlName="vehicle" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono">
              @for (v of vehicles.items(); track v.id) { <option [value]="v.id">{{ v.reg_number }}</option> }
            </select>
            @if (fe('vehicle')) { <span class="text-sm text-over-fg">{{ fe('vehicle') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">DRIVER</span>
            <select formControlName="driver" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5">
              <option value="">Not recorded</option>
              @for (d of drivers.items(); track d.id) { <option [value]="d.id">{{ d.name }}</option> }
            </select>
          </label>

          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">FROM</span>
            <input formControlName="origin" placeholder="Starting point" autocomplete="off"
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            @if (fe('origin')) { <span class="text-sm text-over-fg">{{ fe('origin') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">TO</span>
            <input formControlName="destination" placeholder="Destination" autocomplete="off"
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            @if (fe('destination')) { <span class="text-sm text-over-fg">{{ fe('destination') }}</span> }
          </label>

          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">DATE</span>
            <input type="date" formControlName="date" [max]="today" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            @if (fe('date')) { <span class="text-sm text-over-fg">{{ fe('date') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">TONNAGE (T)</span>
            <input formControlName="tonnage" inputmode="decimal" placeholder="28.5"
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('tonnage')) { <span class="text-sm text-over-fg">{{ fe('tonnage') }}</span> }
          </label>

          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">CARGO</span>
            <input formControlName="cargo" placeholder="What is being carried" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">CUSTOMER</span>
            <input formControlName="customer" placeholder="Optional" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>

          <label class="flex flex-col gap-2 sm:col-span-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">WAYBILL / DELIVERY NOTE NO.</span>
            <input formControlName="reference" placeholder="Optional" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
          </label>

          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">STARTING ODOMETER (KM)</span>
            <input formControlName="odometer_start" inputmode="numeric" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('odometer_start')) { <span class="text-sm text-over-fg">{{ fe('odometer_start') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">CLOSING ODOMETER (KM)</span>
            <input formControlName="odometer_end" inputmode="numeric" placeholder="When the trip ends"
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (badEnd()) { <span class="text-sm text-over-fg">Can't be lower than the starting reading.</span> }
            @else if (fe('odometer_end')) { <span class="text-sm text-over-fg">{{ fe('odometer_end') }}</span> }
          </label>

          <label class="flex flex-col gap-2 sm:col-span-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">NOTES</span>
            <textarea formControlName="notes" rows="3" placeholder="Anything worth remembering about this trip"
                      class="rounded-[14px] border border-line bg-bg px-3.5 py-3"></textarea>
          </label>
        </div>

        @if (error()) { <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div> }

        <div class="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div class="text-sm text-muted">
            @if (distance() !== null) { <span class="font-mono text-text">{{ distance()!.toLocaleString('en-ZA') }} km</span> driven }
            @else { Leave the closing reading empty while the truck is still on the road. }
          </div>
          <div class="flex gap-3">
            <button type="button" (click)="closed.emit()" class="rounded-[14px] border border-line px-6 py-3 font-medium">Cancel</button>
            <button type="submit" [disabled]="busy() || form.invalid || badEnd()"
                    class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
              {{ busy() ? 'Saving…' : 'Save trip' }}
            </button>
          </div>
        </div>
      </form>
    </div>
  `,
})
export class TripFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private trips = inject(TripService);
  vehicles = inject(VehicleService);
  drivers = inject(DriverService);

  presetVehicle = input<string | null>(null);
  existing = input<Trip | null>(null);
  saved = output<void>();
  closed = output<void>();

  busy = signal(false);
  error = signal('');
  private serverErrors = signal<Record<string, string[]>>({});
  today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in the person's own time zone

  form = this.fb.nonNullable.group({
    vehicle: ['', Validators.required],
    driver: [''],
    date: [this.today, Validators.required],
    origin: ['', Validators.required],
    destination: ['', Validators.required],
    cargo: [''],
    customer: [''],
    reference: [''],
    tonnage: ['', Validators.pattern(/^\d+([.,]\d{1,2})?$/)],
    odometer_start: ['', [Validators.required, Validators.pattern(/^\d+$/)]],
    odometer_end: ['', Validators.pattern(/^\d+$/)],
    notes: [''],
  });
  private values = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  badEnd = computed(() => {
    const v = this.values();
    return v.odometer_end !== '' && v.odometer_start !== '' && Number(v.odometer_end) < Number(v.odometer_start);
  });
  distance = computed(() => {
    const v = this.values();
    if (v.odometer_end === '' || v.odometer_start === '' || this.badEnd()) return null;
    return Number(v.odometer_end) - Number(v.odometer_start);
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    if (!this.drivers.loaded()) this.drivers.load().catch(() => {});
    const ex = this.existing();
    if (ex) {
      this.form.patchValue({
        vehicle: ex.vehicle, driver: ex.driver ?? '', date: ex.date, origin: ex.origin, destination: ex.destination,
        cargo: ex.cargo, customer: ex.customer, reference: ex.reference, tonnage: ex.tonnage ?? '',
        odometer_start: String(ex.odometer_start), odometer_end: ex.odometer_end !== null ? String(ex.odometer_end) : '',
        notes: ex.notes,
      });
      return;
    }
    this.fillFromVehicle(this.presetVehicle() ?? this.vehicles.items()[0]?.id ?? '');
    // picking another truck suggests its usual driver and its last odometer reading
    this.form.controls.vehicle.valueChanges.subscribe((id) => this.fillFromVehicle(id));
  }

  private fillFromVehicle(id: string) {
    const v = this.vehicles.items().find((x) => x.id === id);
    this.form.patchValue(
      { vehicle: id, driver: v?.driver ?? '', odometer_start: v ? String(v.odometer) : '' },
      { emitEvent: false },
    );
    this.form.updateValueAndValidity();
  }

  fe(f: string) { return this.serverErrors()[f]?.[0] ?? ''; }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  async submit() {
    if (this.form.invalid || this.badEnd()) return;
    this.busy.set(true);
    this.error.set('');
    this.serverErrors.set({});
    const v = this.form.getRawValue();
    try {
      const payload = {
        vehicle: v.vehicle,
        driver: v.driver || null,
        date: v.date,
        origin: v.origin.trim(),
        destination: v.destination.trim(),
        cargo: v.cargo.trim(),
        customer: v.customer.trim(),
        reference: v.reference.trim(),
        tonnage: v.tonnage ? v.tonnage.replace(',', '.') : null,
        odometer_start: Number(v.odometer_start),
        odometer_end: v.odometer_end ? Number(v.odometer_end) : null,
        notes: v.notes.trim(),
      };
      const ex = this.existing();
      if (ex) await this.trips.update(ex.id, payload);
      else await this.trips.create(payload);
      this.saved.emit();
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && typeof err.error === 'object') {
        const map: Record<string, string[]> = {};
        for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
        this.serverErrors.set(map);
        this.error.set(Object.values(map).flat()[0] ?? 'Check the form.');
      } else if (err.status === 403) {
        this.error.set(err.error?.detail ?? 'You are not allowed to log trips.');
      } else {
        this.error.set(err.status === 0 ? "You're offline. Saving offline is coming soon." : 'Something went wrong. Try again.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
