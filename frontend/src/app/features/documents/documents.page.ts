import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, HostListener, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notification.service';
import { fmtDate } from '../../shared/format';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { DocumentFormComponent } from '../vehicles/document-form.component';
import { DocumentViewerComponent } from './document-viewer.component';
import { DOC_TYPES, DocumentService, VehicleDoc } from '../vehicles/document.service';
import { VehicleService } from '../vehicles/vehicle.service';

type Filter = 'all' | 'overdue' | 'soon' | 'valid';

@Component({
  selector: 'app-documents',
  imports: [RouterLink, IconComponent, DocumentFormComponent, ConfirmDialogComponent, DocumentViewerComponent],
  template: `
    <header class="flex flex-wrap items-end justify-between gap-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">COMPLIANCE</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Document vault</h1>
        <p class="mt-3.5 max-w-xl text-lg text-muted">
          Licence discs, insurance and roadworthy certificates for every vehicle, with the expiry dates that matter.
        </p>
      </div>
      <button type="button" (click)="start()" class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Add document</button>
    </header>

    @if (docs.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved list.</div>
    }

    <div class="mt-8 flex flex-wrap items-center gap-3">
      <select [value]="vehicleId()" (change)="vehicleId.set($any($event.target).value)" aria-label="Vehicle"
              class="h-12 rounded-xl border border-line bg-card px-3.5 font-mono">
        <option value="">All vehicles</option>
        @for (v of vehicles.items(); track v.id) { <option [value]="v.id">{{ v.reg_number }}</option> }
      </select>
      <div class="flex flex-wrap gap-2">
        @for (f of filters; track f.key) {
          <button type="button" (click)="filter.set(f.key)" class="rounded-full px-4 py-2 text-sm"
                  [class]="filter() === f.key ? 'bg-ink text-white dark:bg-cream dark:text-ink' : 'border border-line text-muted'">
            {{ f.label }} <span class="opacity-70">{{ counts()[f.key] }}</span>
          </button>
        }
      </div>
    </div>

    <section class="mt-6 overflow-hidden rounded-3xl border border-line bg-card">
      @if (!shown().length) {
        <div class="p-14 text-center">
          <div class="font-display text-4xl">{{ docs.all().length ? 'Nothing here' : 'No documents yet' }}</div>
          <p class="mx-auto mt-3 max-w-sm text-muted">
            @if (docs.all().length) { No documents match this filter. }
            @else { Add a licence disc, insurance or roadworthy and DriveBase will warn you before it expires. }
          </p>
        </div>
      }
      @for (d of shown(); track d.id) {
        <div class="flex flex-wrap items-center gap-5 border-b border-line px-8 py-5 last:border-b-0">
          <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted"><app-icon name="doc" /></div>
          <div class="min-w-0 flex-1">
            <button type="button" (click)="viewing.set(d)" class="text-left text-lg hover:underline">{{ d.doc_type_label }}</button>
            <div class="mt-1 text-sm text-muted">
              <a [routerLink]="['/vehicles', d.vehicle]" class="font-mono hover:underline">{{ d.vehicle_reg }}</a>
              · @if (d.status === 'overdue') { Expired {{ fmtDate(d.expiry_date) }} } @else { Valid to {{ fmtDate(d.expiry_date) }} }
              @if (d.reference) { · {{ d.reference }} }
              @if (d.url) { · <button type="button" (click)="viewing.set(d)" class="font-medium text-moss hover:underline">View scan</button> }
            </div>
          </div>
          @switch (d.status) {
            @case ('overdue') { <span class="whitespace-nowrap rounded-full bg-over-bg px-3.5 py-1.5 text-sm font-medium text-over-fg">● {{ -d.days_left }}d overdue</span> }
            @case ('soon') { <span class="whitespace-nowrap rounded-full bg-soon-bg px-3.5 py-1.5 text-sm font-medium text-soon-fg">● {{ d.days_left }}d left</span> }
            @default { <span class="whitespace-nowrap text-sm text-muted">Valid</span> }
          }
          <div class="flex items-center gap-2">
            <button type="button" (click)="renew(d)" class="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-line/40">Renew</button>
            <button type="button" (click)="ask(d)" aria-label="Delete document" title="Delete document"
                    class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
          </div>
        </div>
      }
    </section>

    @if (picking()) {
      <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" (click)="picking.set(false)">
        <div role="dialog" aria-label="Choose a vehicle" (click)="$event.stopPropagation()"
             class="w-full max-w-[440px] rounded-3xl border border-line bg-card p-8 shadow-2xl">
          <h2 class="font-display text-3xl">Which vehicle?</h2>
          @if (!vehicles.items().length) {
            <p class="mt-3 text-muted">Add a vehicle first, then you can add its documents.</p>
            <div class="mt-6 flex justify-end gap-3">
              <button type="button" (click)="picking.set(false)" class="rounded-[14px] border border-line px-5 py-3 font-medium">Close</button>
              <a routerLink="/vehicles" class="rounded-[14px] bg-moss px-5 py-3 font-medium text-white">Go to vehicles</a>
            </div>
          } @else {
            <select [value]="pick()" (change)="pick.set($any($event.target).value)" aria-label="Vehicle"
                    class="mt-5 min-h-12 w-full rounded-[14px] border border-line bg-bg px-3.5 font-mono">
              @for (v of vehicles.items(); track v.id) { <option [value]="v.id">{{ v.reg_number }}{{ v.name ? ' · ' + v.name : '' }}</option> }
            </select>
            <div class="mt-6 flex justify-end gap-3">
              <button type="button" (click)="picking.set(false)" class="rounded-[14px] border border-line px-5 py-3 font-medium">Cancel</button>
              <button type="button" (click)="continueWith(pick())" class="rounded-[14px] bg-moss px-5 py-3 font-medium text-white">Continue</button>
            </div>
          }
        </div>
      </div>
    }

    @if (formOpen()) {
      <app-document-form [vehicleId]="chosen()" [existing]="editingDoc()" [takenTypes]="takenFor(chosen())"
                         (closed)="closeForm()" (saved)="onSaved()" />
    }

    @if (viewing(); as v) {
      <app-document-viewer [doc]="v" (closed)="viewing.set(null)" (renew)="viewing.set(null); renew($event)" />
    }

    @if (pending(); as d) {
      <app-confirm-dialog [title]="'Delete the ' + d.doc_type_label.toLowerCase() + ' for ' + d.vehicle_reg + '?'"
        message="Its expiry alerts and reminders will stop."
        [busy]="deleting()" [error]="deleteError()" (confirmed)="confirmDelete()" (cancelled)="pending.set(null)" />
    }
  `,
})
export class DocumentsPage implements OnInit {
  docs = inject(DocumentService);
  vehicles = inject(VehicleService);
  private notify = inject(NotificationService);

  fmtDate = fmtDate;
  filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'overdue', label: 'Overdue' },
    { key: 'soon', label: 'Due soon' },
    { key: 'valid', label: 'Valid' },
  ];

  vehicleId = signal('');
  filter = signal<Filter>('all');

  picking = signal(false);
  pick = signal('');
  formOpen = signal(false);
  chosen = signal('');
  editingDoc = signal<VehicleDoc | null>(null);
  pending = signal<VehicleDoc | null>(null);
  viewing = signal<VehicleDoc | null>(null);
  deleting = signal(false);
  deleteError = signal('');

  private inScope = computed(() => {
    const v = this.vehicleId();
    return this.docs.all().filter((d) => !v || d.vehicle === v);
  });
  counts = computed(() => {
    const list = this.inScope();
    return {
      all: list.length,
      overdue: list.filter((d) => d.status === 'overdue').length,
      soon: list.filter((d) => d.status === 'soon').length,
      valid: list.filter((d) => d.status === 'valid').length,
    };
  });
  shown = computed(() => {
    const f = this.filter();
    return this.inScope()
      .filter((d) => f === 'all' || d.status === f)
      .sort((a, b) => a.days_left - b.days_left); // overdue and soonest first
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.docs.loadAll().catch(() => {});
  }

  takenFor(vehicle: string) {
    return this.docs.all().filter((d) => d.vehicle === vehicle).map((d) => d.doc_type);
  }

  start() {
    const only = this.vehicles.items().length === 1 ? this.vehicles.items()[0].id : '';
    const id = this.vehicleId() || only;
    if (id) { this.continueWith(id); return; }
    this.pick.set(this.vehicles.items()[0]?.id ?? '');
    this.picking.set(true);
  }

  continueWith(id: string) {
    if (!id) return;
    if (this.takenFor(id).length >= DOC_TYPES.length) {
      // every type already exists for this vehicle: use Renew on the existing ones
      this.picking.set(false);
      this.filter.set('all');
      this.vehicleId.set(id);
      return;
    }
    this.chosen.set(id);
    this.editingDoc.set(null);
    this.picking.set(false);
    this.formOpen.set(true);
  }

  renew(d: VehicleDoc) {
    this.chosen.set(d.vehicle);
    this.editingDoc.set(d);
    this.formOpen.set(true);
  }

  closeForm() {
    this.formOpen.set(false);
    this.editingDoc.set(null);
  }

  async onSaved() {
    this.closeForm();
    await this.docs.loadAll().catch(() => {});
    this.notify.load().catch(() => {});
  }

  ask(d: VehicleDoc) {
    this.deleteError.set('');
    this.pending.set(d);
  }

  async confirmDelete() {
    const d = this.pending();
    if (!d) return;
    this.deleting.set(true);
    try {
      await this.docs.remove(d.id);
      this.pending.set(null);
      await this.docs.loadAll().catch(() => {});
      this.notify.load().catch(() => {});
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.deleteError.set(
        err.status === 403 ? 'Only owners and managers can delete.'
          : err.status === 0 ? "You're offline. Try again when you're back online."
          : 'Could not delete. Try again.',
      );
    } finally {
      this.deleting.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  esc() { this.picking.set(false); }
}
