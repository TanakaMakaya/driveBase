import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Vehicle, VehicleService } from './vehicle.service';

@Component({
  selector: 'app-vehicle-form',
  imports: [ReactiveFormsModule],
  template: `
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="submit()" (click)="$event.stopPropagation()"
            role="dialog" [attr.aria-label]="existing() ? 'Edit vehicle' : 'Add vehicle'"
            class="max-h-[92vh] w-full max-w-[640px] overflow-y-auto rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <div class="flex items-start justify-between">
          <h2 class="font-display text-4xl">{{ existing() ? 'Edit vehicle' : 'Add vehicle' }}</h2>
          <button type="button" (click)="closed.emit()" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
        </div>

        <div class="mt-6 grid gap-5 sm:grid-cols-2">
          <label class="flex flex-col gap-2 sm:col-span-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">REGISTRATION</span>
            <input formControlName="reg_number" placeholder="DX 41 TK GP" autofocus
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono text-lg uppercase" />
            @if (fe('reg_number')) { <span class="text-sm text-over-fg">{{ fe('reg_number') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">TYPE / NAME</span>
            <input formControlName="name" placeholder="Tractor unit" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">YEAR</span>
            <input formControlName="year" inputmode="numeric" placeholder="2019" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
            @if (fe('year')) { <span class="text-sm text-over-fg">{{ fe('year') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">MAKE</span>
            <input formControlName="make" placeholder="Volvo" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">MODEL</span>
            <input formControlName="model" placeholder="FH 440" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">ODOMETER (KM)</span>
            <input formControlName="odometer" inputmode="numeric" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('odometer')) { <span class="text-sm text-over-fg">{{ fe('odometer') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">VIN (OPTIONAL)</span>
            <input formControlName="vin" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono uppercase" />
          </label>
        </div>

        @if (error()) {
          <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }

        <div class="mt-8 flex justify-end gap-3">
          <button type="button" (click)="closed.emit()" class="rounded-[14px] border border-line px-6 py-3 font-medium">Cancel</button>
          <button type="submit" [disabled]="busy() || form.invalid"
                  class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
            {{ busy() ? 'Saving…' : 'Save vehicle' }}
          </button>
        </div>
      </form>
    </div>
  `,
})
export class VehicleFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private vehicles = inject(VehicleService);

  existing = input<Vehicle | null>(null);
  saved = output<void>();
  closed = output<void>();

  busy = signal(false);
  error = signal('');
  private serverErrors = signal<Record<string, string[]>>({});

  form = this.fb.nonNullable.group({
    reg_number: ['', Validators.required],
    name: [''],
    year: ['', Validators.pattern(/^\d{4}$/)],
    make: [''],
    model: [''],
    odometer: ['0', Validators.pattern(/^\d+$/)],
    vin: [''],
  });

  ngOnInit() {
    const v = this.existing();
    if (v) {
      this.form.patchValue({
        reg_number: v.reg_number, name: v.name, year: v.year ? String(v.year) : '',
        make: v.make, model: v.model, odometer: String(v.odometer), vin: v.vin,
      });
    }
  }

  fe(f: string) { return this.serverErrors()[f]?.[0] ?? ''; }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  async submit() {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.serverErrors.set({});
    const v = this.form.getRawValue();
    try {
      const payload = {
        reg_number: v.reg_number.trim().toUpperCase(),
        name: v.name.trim(),
        year: v.year ? Number(v.year) : null,
        make: v.make.trim(),
        model: v.model.trim(),
        odometer: v.odometer ? Number(v.odometer) : 0,
        vin: v.vin.trim().toUpperCase(),
      };
      const ex = this.existing();
      if (ex) await this.vehicles.update(ex.id, payload);
      else await this.vehicles.create(payload);
      this.saved.emit();
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && typeof err.error === 'object') {
        const map: Record<string, string[]> = {};
        for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
        this.serverErrors.set(map);
      } else if (err.status === 403) {
        this.error.set(err.error?.detail ?? 'You are not allowed to add vehicles.');
      } else if (err.status === 0) {
        this.error.set("You're offline. Saving offline is coming soon.");
      } else {
        this.error.set('Something went wrong. Try again.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}