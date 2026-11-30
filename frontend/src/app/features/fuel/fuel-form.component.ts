import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, UploadService } from '../../core/upload.service';
import { money } from '../../shared/format';
import { DriverService } from '../drivers/driver.service';
import { VehicleService } from '../vehicles/vehicle.service';
import { FuelLog, FuelService } from './fuel.service';

@Component({
  selector: 'app-fuel-form',
  imports: [ReactiveFormsModule],
  template: `
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="submit()" (click)="$event.stopPropagation()" role="dialog" [attr.aria-label]="existing() ? 'Edit fuel fill' : 'Log fuel'"
            class="max-h-[92vh] w-full max-w-[640px] overflow-y-auto rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <div class="flex items-start justify-between">
          <h2 class="font-display text-4xl">{{ existing() ? 'Edit fuel fill' : 'Log fuel' }}</h2>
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
            <span class="text-xs font-medium tracking-[.14em] text-muted">DATE</span>
            <input type="date" formControlName="date" [max]="today" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            @if (fe('date')) { <span class="text-sm text-over-fg">{{ fe('date') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">ODOMETER (KM)</span>
            <input formControlName="odometer" inputmode="numeric" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">LITRES</span>
            <input formControlName="litres" inputmode="decimal" placeholder="212" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('litres')) { <span class="text-sm text-over-fg">{{ fe('litres') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">AMOUNT (R)</span>
            <input formControlName="amount" inputmode="decimal" placeholder="4876.00" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('amount')) { <span class="text-sm text-over-fg">{{ fe('amount') }}</span> }
          </label>
          <label class="flex flex-col gap-2 sm:col-span-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">STATION (OPTIONAL)</span>
            <input formControlName="station" placeholder="Engen Beaufort West" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
        </div>

        <label class="mt-5 flex cursor-pointer items-center justify-center rounded-[14px] border-2 border-dashed border-line px-4 py-4 text-center text-sm text-muted hover:border-moss">
          <input type="file" accept="image/*,application/pdf" class="hidden" (change)="pick($event)" />
          {{ file()?.name ?? 'Attach receipt photo (optional)' }}
        </label>

        @if (error()) { <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div> }

        <div class="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div class="text-sm text-muted">
            @if (perLitre() !== null) { <span class="font-mono text-text">{{ money(perLitre()) }}</span> per litre }
          </div>
          <div class="flex gap-3">
            <button type="button" (click)="closed.emit()" class="rounded-[14px] border border-line px-6 py-3 font-medium">Cancel</button>
            <button type="submit" [disabled]="busy() || form.invalid" class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
              {{ busy() ? 'Saving…' : 'Save fill' }}
            </button>
          </div>
        </div>
      </form>
    </div>
  `,
})
export class FuelFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private fuel = inject(FuelService);
  private uploads = inject(UploadService);
  vehicles = inject(VehicleService);
  drivers = inject(DriverService);

  presetVehicle = input<string | null>(null);
  existing = input<FuelLog | null>(null);
  saved = output<void>();
  closed = output<void>();

  money = money;
  today = new Date().toLocaleDateString('en-CA');
  busy = signal(false);
  error = signal('');
  file = signal<File | null>(null);
  private serverErrors = signal<Record<string, string[]>>({});

  private num = /^\d+([.,]\d{1,2})?$/;
  form = this.fb.nonNullable.group({
    vehicle: ['', Validators.required],
    driver: [''],
    date: [this.today, Validators.required],
    odometer: ['', Validators.pattern(/^\d+$/)],
    litres: ['', [Validators.required, Validators.pattern(this.num)]],
    amount: ['', [Validators.required, Validators.pattern(this.num)]],
    station: [''],
  });
  private values = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    if (!this.drivers.loaded()) this.drivers.load().catch(() => {});
    const first = this.presetVehicle() ?? this.vehicles.items()[0]?.id ?? '';
    this.form.patchValue({ vehicle: first });
    this.fillDriverFrom(first);
    // picking another truck suggests its assigned driver
    this.form.controls.vehicle.valueChanges.subscribe((id) => this.fillDriverFrom(id));
    const ex = this.existing();
    if (ex) {
      this.form.patchValue({
        vehicle: ex.vehicle, date: ex.date, odometer: ex.odometer ? String(ex.odometer) : '',
        litres: ex.litres, amount: ex.amount, station: ex.station,
      });
      this.form.patchValue({ driver: ex.driver ?? '' }, { emitEvent: false }); // keep the recorded driver
    }
  }

  private fillDriverFrom(vehicleId: string) {
    const v = this.vehicles.items().find((x) => x.id === vehicleId);
    this.form.patchValue({ driver: v?.driver ?? '' }, { emitEvent: false });
  }

  perLitre() {
    const v = this.values();
    const l = Number((v.litres ?? '').replace(',', '.'));
    const a = Number((v.amount ?? '').replace(',', '.'));
    return l > 0 && a >= 0 ? a / l : null;
  }

  fe(f: string) { return this.serverErrors()[f]?.[0] ?? ''; }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  pick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    this.error.set('');
    if (f && !ALLOWED_TYPES.includes(f.type)) { this.error.set('Use a photo (JPG, PNG, WebP) or a PDF.'); input.value = ''; return; }
    if (f && f.size > MAX_UPLOAD_BYTES) { this.error.set('Files must be 10 MB or smaller.'); input.value = ''; return; }
    this.file.set(f);
  }

  async submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.serverErrors.set({});
    const v = this.form.getRawValue();
    try {
      const file_key = this.file() ? await this.uploads.upload(this.file()!, 'attachments') : undefined;
      const payload = {
        vehicle: v.vehicle,
        driver: v.driver || null,
        date: v.date,
        odometer: v.odometer ? Number(v.odometer) : null,
        litres: v.litres.replace(',', '.'),
        amount: v.amount.replace(',', '.'),
        station: v.station.trim(),
        ...(file_key ? { file_key } : {}),
      };
      const ex = this.existing();
      if (ex) await this.fuel.update(ex.id, payload);
      else await this.fuel.create(payload);
      this.saved.emit();
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && typeof err.error === 'object') {
        const map: Record<string, string[]> = {};
        for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
        this.serverErrors.set(map);
        this.error.set(Object.values(map).flat()[0] ?? 'Check the form.');
      } else if (err.status === 403) {
        this.error.set(err.error?.detail ?? 'You are not allowed to log fuel.');
      } else {
        this.error.set(err.status === 0 ? "You're offline. Saving offline is coming soon." : 'Something went wrong. Try again.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}