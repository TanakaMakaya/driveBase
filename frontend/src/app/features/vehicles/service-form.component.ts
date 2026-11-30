import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, UploadService } from '../../core/upload.service';
import { money } from '../../shared/format';
import { SERVICE_TYPES, ServiceRecord, ServiceRecordService } from './service-record.service';

type Kind = 'receipt' | 'invoice';

@Component({
  selector: 'app-service-form',
  imports: [ReactiveFormsModule],
  template: `
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="submit()" (click)="$event.stopPropagation()"
            role="dialog" [attr.aria-label]="existing() ? 'Edit service' : 'Log a service'"
            class="max-h-[92vh] w-full max-w-[680px] overflow-y-auto rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <div class="flex items-start justify-between">
          <h2 class="font-display text-4xl">{{ existing() ? 'Edit service' : 'Log a service' }}</h2>
          <button type="button" (click)="closed.emit()" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
        </div>

        <div class="mt-6 grid gap-5 sm:grid-cols-2">
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">DATE</span>
            <input type="date" formControlName="date" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">ODOMETER (KM)</span>
            <input formControlName="odometer" inputmode="numeric" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">SERVICE TYPE</span>
            <select formControlName="service_type" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5">
              @for (t of types; track t.value) { <option [value]="t.value">{{ t.label }}</option> }
            </select>
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">SUPPLIER</span>
            <input formControlName="supplier" placeholder="Truck Centre Midrand" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2 sm:col-span-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">WHAT WAS DONE</span>
            <input formControlName="description" placeholder="Front pads and discs" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">PARTS COST (R)</span>
            <input formControlName="parts_cost" inputmode="decimal" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('parts_cost')) { <span class="text-sm text-over-fg">{{ fe('parts_cost') }}</span> }
          </label>
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">LABOUR COST (R)</span>
            <input formControlName="labour_cost" inputmode="decimal" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 font-mono" />
            @if (fe('labour_cost')) { <span class="text-sm text-over-fg">{{ fe('labour_cost') }}</span> }
          </label>
        </div>

        <div class="mt-5 grid gap-3 sm:grid-cols-2">
          <label class="flex cursor-pointer items-center justify-center rounded-[14px] border-2 border-dashed border-line px-4 py-4 text-center text-sm text-muted hover:border-moss">
            <input type="file" accept="image/*,application/pdf" class="hidden" (change)="pick('receipt', $event)" />
            {{ receipt()?.name ?? 'Attach parts receipt' }}
          </label>
          <label class="flex cursor-pointer items-center justify-center rounded-[14px] border-2 border-dashed border-line px-4 py-4 text-center text-sm text-muted hover:border-moss">
            <input type="file" accept="image/*,application/pdf" class="hidden" (change)="pick('invoice', $event)" />
            {{ invoice()?.name ?? 'Attach labour invoice' }}
          </label>
        </div>

        @if (error()) {
          <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }

        <div class="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div class="text-sm text-muted">Total <span class="ml-1 font-display text-3xl text-text">{{ money(total()) }}</span></div>
          <div class="flex gap-3">
            <button type="button" (click)="closed.emit()" class="rounded-[14px] border border-line px-6 py-3 font-medium">
              {{ recordSaved() ? 'Close' : 'Cancel' }}
            </button>
            @if (!recordSaved()) {
              <button type="submit" [disabled]="busy() || form.invalid"
                      class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
                {{ busy() ? 'Saving…' : 'Save service' }}
              </button>
            }
          </div>
        </div>
      </form>
    </div>
  `,
})
export class ServiceFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private records = inject(ServiceRecordService);
  private uploads = inject(UploadService);

  vehicleId = input.required<string>();
  odometer = input(0);
  existing = input<ServiceRecord | null>(null);
  saved = output<void>();
  closed = output<void>();

  types = SERVICE_TYPES;
  money = money;
  busy = signal(false);
  error = signal('');
  recordSaved = signal(false);
  receipt = signal<File | null>(null);
  invoice = signal<File | null>(null);
  private serverErrors = signal<Record<string, string[]>>({});

  private cost = /^\d+([.,]\d{1,2})?$/;
  form = this.fb.nonNullable.group({
    date: [new Date().toLocaleDateString('en-CA'), Validators.required],
    odometer: ['', Validators.pattern(/^\d+$/)],
    service_type: ['general_service', Validators.required],
    description: [''],
    supplier: [''],
    parts_cost: ['0', [Validators.required, Validators.pattern(this.cost)]],
    labour_cost: ['0', [Validators.required, Validators.pattern(this.cost)]],
  });
  private values = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  ngOnInit() {
    const r = this.existing();
    if (r) {
      this.form.patchValue({
        date: r.date, odometer: r.odometer ? String(r.odometer) : '', service_type: r.service_type,
        description: r.description, supplier: r.supplier, parts_cost: r.parts_cost, labour_cost: r.labour_cost,
      });
    }
  }

  total() {
    const v = this.values();
    return this.num(v.parts_cost) + this.num(v.labour_cost);
  }
  private num(s: string | undefined) { return Number((s ?? '0').replace(',', '.')) || 0; }
  fe(f: string) { return this.serverErrors()[f]?.[0] ?? ''; }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  pick(kind: Kind, ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    this.error.set('');
    if (f && !ALLOWED_TYPES.includes(f.type)) { this.error.set('Use a photo (JPG, PNG, WebP) or a PDF.'); input.value = ''; return; }
    if (f && f.size > MAX_UPLOAD_BYTES) { this.error.set('Files must be 10 MB or smaller.'); input.value = ''; return; }
    (kind === 'receipt' ? this.receipt : this.invoice).set(f);
  }

  async submit() {
    if (this.form.invalid || this.recordSaved()) return;
    this.busy.set(true);
    this.error.set('');
    this.serverErrors.set({});
    const v = this.form.getRawValue();
    let recordId: string;
    try {
      const payload = {
        vehicle: this.vehicleId(),
        date: v.date,
        odometer: v.odometer ? Number(v.odometer) : null,
        service_type: v.service_type,
        description: v.description.trim(),
        supplier: v.supplier.trim(),
        parts_cost: v.parts_cost.replace(',', '.'),
        labour_cost: v.labour_cost.replace(',', '.'),
      };
      const ex = this.existing();
      const rec = ex ? await this.records.update(ex.id, payload) : await this.records.create(payload);
      recordId = rec.id;
      this.recordSaved.set(true);
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && typeof err.error === 'object') {
        const map: Record<string, string[]> = {};
        for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
        this.serverErrors.set(map);
        this.error.set(Object.values(map).flat()[0] ?? 'Check the form.');
      } else if (err.status === 403) {
        this.error.set(err.error?.detail ?? 'You are not allowed to log services.');
      } else {
        this.error.set(err.status === 0 ? "You're offline. Saving offline is coming soon." : 'Something went wrong. Try again.');
      }
      this.busy.set(false);
      return;
    }

    // record saved; now the files
    try {
      for (const [file, kind] of [[this.receipt(), 'receipt'], [this.invoice(), 'invoice']] as [File | null, Kind][]) {
        if (!file) continue;
        const key = await this.uploads.upload(file, 'attachments');
        await this.records.addAttachment(recordId, kind, key);
      }
      this.saved.emit();
    } catch {
      this.error.set('The service was saved, but a file could not be uploaded. You can close this and try attaching it again later.');
      this.saved.emit();
    } finally {
      this.busy.set(false);
    }
  }
}