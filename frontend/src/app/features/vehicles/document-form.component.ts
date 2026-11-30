import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, HostListener, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, UploadService } from '../../core/upload.service';
import { DOC_TYPES, DocumentService, VehicleDoc } from './document.service';

@Component({
  selector: 'app-document-form',
  imports: [ReactiveFormsModule],
  template: `
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="closed.emit()">
      <form [formGroup]="form" (ngSubmit)="submit()" (click)="$event.stopPropagation()"
            role="dialog" [attr.aria-label]="title()"
            class="max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-3xl border border-line bg-card p-8 shadow-2xl">
        <div class="flex items-start justify-between">
          <h2 class="font-display text-4xl">{{ title() }}</h2>
          <button type="button" (click)="closed.emit()" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
        </div>

        <div class="mt-6 flex flex-col gap-5">
          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">DOCUMENT</span>
            <select formControlName="doc_type" class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5 disabled:opacity-60">
              @for (t of available(); track t.value) { <option [value]="t.value">{{ t.label }}</option> }
            </select>
            @if (fe('doc_type')) { <span class="text-sm text-over-fg">{{ fe('doc_type') }}</span> }
          </label>

          @if (isOther()) {
            <label class="flex flex-col gap-2">
              <span class="text-xs font-medium tracking-[.14em] text-muted">NAME</span>
              <input formControlName="name" maxlength="80" placeholder="Fire extinguisher, tracker, permit…"
                     class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
              @if (fe('name')) { <span class="text-sm text-over-fg">{{ fe('name') }}</span> }
            </label>
          }

          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">EXPIRY DATE</span>
            <div class="flex gap-2">
              <input type="date" formControlName="expiry_date" class="min-h-12 flex-1 rounded-[14px] border border-line bg-bg px-3.5" />
              <button type="button" (click)="plusYear()" class="rounded-[14px] border border-line px-4 text-sm font-medium">+ 1 year</button>
            </div>
            @if (fe('expiry_date')) { <span class="text-sm text-over-fg">{{ fe('expiry_date') }}</span> }
          </label>

          <label class="flex flex-col gap-2">
            <span class="text-xs font-medium tracking-[.14em] text-muted">REFERENCE (OPTIONAL)</span>
            <input formControlName="reference" placeholder="Policy or certificate number"
                   class="min-h-12 rounded-[14px] border border-line bg-bg px-3.5" />
          </label>

          <label class="flex cursor-pointer items-center justify-center rounded-[14px] border-2 border-dashed border-line px-4 py-4 text-center text-sm text-muted hover:border-moss">
            <input type="file" accept="image/*,application/pdf" class="hidden" (change)="pick($event)" />
            {{ file()?.name ?? (existing()?.url ? 'Replace the scan or photo' : 'Attach a scan or photo (optional)') }}
          </label>
        </div>

        @if (error()) {
          <div role="alert" class="mt-5 rounded-xl bg-over-bg px-4 py-3 text-sm text-over-fg">{{ error() }}</div>
        }

        <div class="mt-8 flex justify-end gap-3">
          <button type="button" (click)="closed.emit()" class="rounded-[14px] border border-line px-6 py-3 font-medium">Cancel</button>
          <button type="submit" [disabled]="busy() || form.invalid || (isOther() && !form.controls.name.value.trim())"
                  class="rounded-[14px] bg-moss px-6 py-3 font-medium text-white disabled:opacity-50">
            {{ busy() ? 'Saving…' : (existing() ? 'Save new date' : 'Add document') }}
          </button>
        </div>
      </form>
    </div>
  `,
})
export class DocumentFormComponent {
  private fb = inject(FormBuilder);
  private docs = inject(DocumentService);
  private uploads = inject(UploadService);

  vehicleId = input.required<string>();
  existing = input<VehicleDoc | null>(null);
  takenTypes = input<string[]>([]);
  saved = output<void>();
  closed = output<void>();

  busy = signal(false);
  error = signal('');
  file = signal<File | null>(null);
  private serverErrors = signal<Record<string, string[]>>({});

  form = this.fb.nonNullable.group({
    doc_type: ['', Validators.required],
    name: [''],
    expiry_date: ['', Validators.required],
    reference: [''],
  });

  private docType = toSignal(this.form.controls.doc_type.valueChanges, { initialValue: '' });
  isOther = computed(() => (this.existing()?.doc_type ?? this.docType()) === 'other');

  constructor() {
    queueMicrotask(() => {
      const d = this.existing();
      if (d) {
        this.form.patchValue({ doc_type: d.doc_type, name: d.name ?? '', expiry_date: d.expiry_date, reference: d.reference });
        this.form.controls.doc_type.disable();
      } else {
        this.form.patchValue({ doc_type: this.available()[0]?.value ?? '' });
      }
    });
  }

  title() {
    const d = this.existing();
    return d ? `Renew ${d.doc_type_label.toLowerCase()}` : 'Add document';
  }

  available() {
    const d = this.existing();
    return d ? DOC_TYPES.filter((t) => t.value === d.doc_type) : DOC_TYPES.filter((t) => t.value === 'other' || !this.takenTypes().includes(t.value));
  }

  fe(f: string) { return this.serverErrors()[f]?.[0] ?? ''; }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  plusYear() {
    const current = this.form.controls.expiry_date.value || this.existing()?.expiry_date;
    const base = current ? new Date(current + 'T00:00:00') : new Date();
    base.setFullYear(base.getFullYear() + 1);
    this.form.controls.expiry_date.setValue(base.toLocaleDateString('en-CA'));
  }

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
      const base = { expiry_date: v.expiry_date, reference: v.reference.trim(), ...(file_key ? { file_key } : {}) };
      const d = this.existing();
      if (d) await this.docs.update(d.id, d.doc_type === 'other' ? { ...base, name: v.name.trim() } : base);
      else await this.docs.create({ vehicle: this.vehicleId(), doc_type: v.doc_type, name: v.doc_type === 'other' ? v.name.trim() : '', ...base });
      this.saved.emit();
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 400 && typeof err.error === 'object') {
        const map: Record<string, string[]> = {};
        for (const [k, val] of Object.entries(err.error)) map[k] = Array.isArray(val) ? val.map(String) : [String(val)];
        this.serverErrors.set(map);
        this.error.set(Object.values(map).flat()[0] ?? 'Check the form.');
      } else if (err.status === 403) {
        this.error.set(err.error?.detail ?? 'You are not allowed to change documents.');
      } else {
        this.error.set(err.status === 0 ? "You're offline. Saving offline is coming soon." : 'Something went wrong. Try again.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}