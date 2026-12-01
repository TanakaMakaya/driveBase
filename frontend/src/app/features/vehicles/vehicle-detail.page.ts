import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notification.service';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { fmtDate, money } from '../../shared/format';
import { IconComponent } from '../../shared/ui/icon.component';
import { DriverService } from '../drivers/driver.service';
import { DOC_TYPES, DocumentService, VehicleDoc } from './document.service';
import { DocumentFormComponent } from './document-form.component';
import { SERVICE_TYPES, ServiceRecord, ServiceRecordService } from './service-record.service';
import { VehicleFormComponent } from './vehicle-form.component';
import { LoaderComponent } from '../../shared/ui/loader.component';
import { DocumentViewerComponent } from '../documents/document-viewer.component';
import { ServiceFormComponent } from './service-form.component';
import { VehicleService } from './vehicle.service';
import { ExportMenuComponent } from '../reports/export-menu.component';

@Component({
  selector: 'app-vehicle-detail',
  imports: [RouterLink, IconComponent, ServiceFormComponent, DocumentFormComponent, ExportMenuComponent, VehicleFormComponent, ConfirmDialogComponent, DocumentViewerComponent, LoaderComponent],
  template: `
    @if (!vehicle()) {
      <div class="py-20 text-center text-muted">
        @if (vehicles.loading() || !vehicles.loaded()) { <span class="inline-flex"><app-loader [size]="88" /></span> }
        @else { Vehicle not found. <a routerLink="/vehicles" class="text-moss underline">Back to vehicles</a> }
      </div>
    } @else {
      <header class="flex flex-wrap items-end justify-between gap-6">
        <app-export-menu kind="vehicle" [vehicleId]="vehicle()!.id" [reg]="vehicle()!.reg_number" />
        <div>
          <div class="text-[13px] font-medium tracking-[.2em] text-muted">
            <a routerLink="/vehicles" class="hover:underline">VEHICLES</a> / DETAIL
          </div>
          <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">{{ vehicle()!.name || vehicle()!.reg_number }}</h1>
          <div class="mt-3.5 text-lg text-muted">
            <span class="font-mono text-text">{{ vehicle()!.reg_number }}</span>
            @if (vehicle()!.year) { · {{ vehicle()!.year }} }
            @if (vehicle()!.make || vehicle()!.model) { · {{ vehicle()!.make }} {{ vehicle()!.model }} }
          </div>
          <label class="mt-4 flex items-center gap-3 text-sm text-muted">
            Driver
            <select (change)="assignDriver($any($event.target).value)"
                    class="rounded-xl border border-line bg-card px-3 py-2 text-text">
              <option value="" [selected]="!vehicle()!.driver">Unassigned</option>
              @for (d of drivers.items(); track d.id) {
                <option [value]="d.id" [selected]="d.id === vehicle()!.driver">{{ d.name }}</option>
              }
            </select>
          </label>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <button type="button" (click)="editing.set(true)" aria-label="Edit vehicle" title="Edit vehicle"
                  class="grid size-[52px] place-items-center rounded-[14px] border border-line text-muted hover:bg-line/40 hover:text-text"><app-icon name="edit" [size]="20" /></button>
          <button type="button" (click)="ask({ kind: 'vehicle', label: vehicle()!.reg_number })" aria-label="Delete vehicle" title="Delete vehicle"
                  class="grid size-[52px] place-items-center rounded-[14px] border border-line text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="20" /></button>
          <button type="button" (click)="adding.set(true)"
                  class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Log service</button>
        </div>
      </header>

      <section class="mt-8 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
        <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
          <div class="text-[13px] font-medium tracking-[.16em] text-muted">ODOMETER</div>
          <div class="font-display text-5xl leading-none">{{ vehicle()!.odometer.toLocaleString('en-ZA') }} <span class="text-xl text-muted">km</span></div>
        </div>
        <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
          <div class="text-[13px] font-medium tracking-[.16em] text-muted">LAST SERVICE</div>
          <div class="font-display text-5xl leading-none">{{ lastService() ? fmtDate(lastService()!.date) : '—' }}</div>
          @if (lastService()?.odometer) { <div class="text-[15px] text-muted">at {{ lastService()!.odometer!.toLocaleString('en-ZA') }} km</div> }
        </div>
        <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
          <div class="text-[13px] font-medium tracking-[.16em] text-muted">TYRES LAST CHANGED</div>
          <div class="font-display text-5xl leading-none">{{ lastTyres() ? fmtDate(lastTyres()!.date) : '—' }}</div>
        </div>
        <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
          <div class="text-[13px] font-medium tracking-[.16em] text-muted">SPEND · {{ yearLabel() }}</div>
          <div class="font-display text-5xl leading-none">{{ money(spend().total) }}</div>
          <div class="text-[15px] text-muted">parts {{ money(spend().parts) }} · labour {{ money(spend().labour) }}</div>
        </div>
      </section>

      <section class="mt-8 overflow-hidden rounded-3xl border border-line bg-card">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-8 py-6">
          <h2 class="text-[15px] font-semibold tracking-[.18em]">DOCUMENTS</h2>
          <button type="button" (click)="openDoc(null)" class="text-[15px] font-medium text-moss hover:underline">+ Add document</button>
        </div>
        @if (!docs.items().length && !docs.loading()) {
          <div class="px-8 py-10 text-center text-muted">
            No documents yet. Add the licence disc, insurance and roadworthy so DriveBase can warn you before they expire.
          </div>
        }
        @for (d of docs.items(); track d.id) {
          <div class="flex flex-wrap items-center justify-between gap-4 border-b border-line px-8 py-5 last:border-b-0">
            <div class="min-w-0">
              <div class="text-lg">{{ d.doc_type_label }}</div>
              <div class="mt-1 text-sm text-muted">
                @if (d.status === 'overdue') { Expired {{ fmtDate(d.expiry_date) }} }
                @else { Valid to {{ fmtDate(d.expiry_date) }} }
                @if (d.reference) { · {{ d.reference }} }
                @if (d.url) { · <button type="button" (click)="viewing.set(d)" class="font-medium text-moss hover:underline">View scan</button> }
              </div>
            </div>
            <div class="flex items-center gap-4">
              @switch (d.status) {
                @case ('overdue') { <span class="whitespace-nowrap rounded-full bg-over-bg px-3.5 py-1.5 text-sm font-medium text-over-fg">● {{ -d.days_left }}d overdue</span> }
                @case ('soon') { <span class="whitespace-nowrap rounded-full bg-soon-bg px-3.5 py-1.5 text-sm font-medium text-soon-fg">● {{ d.days_left }}d left</span> }
                @default { <span class="whitespace-nowrap text-sm text-muted">Valid</span> }
              }
              <button type="button" (click)="openDoc(d)" class="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-line/40">Renew</button>
              <button type="button" (click)="ask({ kind: 'doc', id: d.id, label: d.doc_type_label })" aria-label="Delete document" title="Delete document"
                      class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
            </div>
          </div>
        }
      </section>

      <section class="mt-8 overflow-hidden rounded-3xl border border-line bg-card">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-8 py-6">
          <h2 class="text-[15px] font-semibold tracking-[.18em]">SERVICE HISTORY</h2>
          <div class="flex flex-wrap gap-2">
            <button type="button" (click)="year.set(null)"
                    class="rounded-full px-4 py-1.5 text-sm"
                    [class]="year() === null ? 'bg-ink text-white dark:bg-cream dark:text-ink' : 'border border-line text-muted'">All</button>
            @for (y of years(); track y) {
              <button type="button" (click)="year.set(y)" class="rounded-full px-4 py-1.5 text-sm"
                      [class]="year() === y ? 'bg-ink text-white dark:bg-cream dark:text-ink' : 'border border-line text-muted'">{{ y }}</button>
            }
          </div>
        </div>

        @if (records.offline()) {
          <div class="bg-soon-bg px-8 py-3 text-sm text-soon-fg">You're offline. Showing the last saved history.</div>
        }

        @if (!shown().length) {
          <div class="p-12 text-center">
            @if (records.loading()) {
              <div class="grid place-items-center"><app-loader [size]="88" label="Loading services" /></div>
            } @else {
              <div class="font-display text-3xl">No services logged</div>
              <p class="mt-2 text-muted">Log the first service to start the cost history.</p>
            }
          </div>
        }

        @for (r of shown(); track r.id) {
          <div class="flex items-start gap-5 border-b border-line px-8 py-5 last:border-b-0">
            <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted"><app-icon name="svc" /></div>
            <div class="min-w-0 flex-1">
              <div class="text-lg">
                {{ typeLabel(r.service_type) }}@if (r.description) {: {{ r.description }} }
                @if (r.supplier) { <span class="text-muted"> · {{ r.supplier }}</span> }
              </div>
              <div class="mt-1 text-sm text-muted">
                {{ fmtDate(r.date) }}
                @if (r.odometer) { · {{ r.odometer.toLocaleString('en-ZA') }} km }
                · parts {{ money(r.parts_cost) }} · labour {{ money(r.labour_cost) }}
              </div>
              @if (r.attachments.length) {
                <div class="mt-2 flex flex-wrap gap-3 text-sm font-medium text-moss">
                  @for (a of r.attachments; track a.id) {
                    <a [href]="a.url" target="_blank" rel="noopener" class="hover:underline">
                      {{ a.kind === 'invoice' ? 'Labour invoice' : 'Parts receipt' }} ↗
                    </a>
                  }
                </div>
              }
            </div>
            <div class="text-right">
              <div class="whitespace-nowrap text-lg font-medium">{{ money(r.total_cost) }}</div>
              <div class="mt-1 flex justify-end gap-1">
                <button type="button" (click)="editService(r)" aria-label="Edit service" title="Edit service"
                        class="grid size-10 place-items-center rounded-xl text-muted hover:bg-line/50 hover:text-text"><app-icon name="edit" [size]="18" /></button>
                <button type="button" (click)="ask({ kind: 'service', id: r.id, label: typeLabel(r.service_type) })" aria-label="Delete service" title="Delete service"
                        class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
              </div>
            </div>
          </div>
        }
      </section>

      @if (adding()) {
        <app-service-form [vehicleId]="vehicle()!.id" [odometer]="vehicle()!.odometer" [existing]="svcEditing()"
                          (closed)="closeService()" (saved)="onSaved()" />
      }
      @if (docOpen()) {
        <app-document-form [vehicleId]="vehicle()!.id" [existing]="docEditing()" [takenTypes]="takenTypes()"
                           (closed)="docOpen.set(false)" (saved)="onDocSaved()" />
      }
      @if (viewing(); as v) {
        <app-document-viewer [doc]="v" (closed)="viewing.set(null)" (renew)="viewing.set(null); openDoc($event)" />
      }
      @if (editing()) {
        <app-vehicle-form [existing]="vehicle()" (closed)="editing.set(false)" (saved)="editing.set(false)" />
      }
      @if (pending(); as p) {
        <app-confirm-dialog [title]="pendingTitle(p)" [message]="pendingText(p)" [busy]="deleting()" [error]="deleteError()"
                            (confirmed)="confirmDelete()" (cancelled)="pending.set(null)" />
      }
    }
  `,
})
export class VehicleDetailPage implements OnInit {
  private route = inject(ActivatedRoute);
  vehicles = inject(VehicleService);
  records = inject(ServiceRecordService);
  docs = inject(DocumentService);
  drivers = inject(DriverService);

  money = money;
  fmtDate = fmtDate;
  docTypes = DOC_TYPES;
  adding = signal(false);
  docOpen = signal(false);
  docEditing = signal<VehicleDoc | null>(null);
  year = signal<number | null>(null);
  private router = inject(Router);
  private notify = inject(NotificationService);
  editing = signal(false);
  viewing = signal<VehicleDoc | null>(null);
  svcEditing = signal<ServiceRecord | null>(null);
  pending = signal<{ kind: 'vehicle' | 'service' | 'doc'; id?: string; label: string } | null>(null);
  deleting = signal(false);
  deleteError = signal('');
  private id = this.route.snapshot.paramMap.get('id') ?? '';

  vehicle = computed(() => this.vehicles.items().find((v) => v.id === this.id) ?? null);
  takenTypes = computed(() => this.docs.items().map((d) => d.doc_type));
  years = computed(() =>
    [...new Set(this.records.items().map((r) => Number(r.date.slice(0, 4))))].sort((a, b) => b - a),
  );
  shown = computed(() => {
    const y = this.year();
    return y === null ? this.records.items() : this.records.items().filter((r) => r.date.startsWith(String(y)));
  });
  yearLabel = computed(() => this.year() ?? 'ALL TIME');
  lastService = computed(() =>
    this.records.items().find((r) => r.service_type === 'general_service' || r.service_type === 'oil_change'),
  );
  lastTyres = computed(() => this.records.items().find((r) => r.service_type === 'tyres'));
  spend = computed(() => {
    let parts = 0, labour = 0;
    for (const r of this.shown()) { parts += Number(r.parts_cost); labour += Number(r.labour_cost); }
    return { parts, labour, total: parts + labour };
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.records.loadFor(this.id).catch(() => {});
    this.docs.loadFor(this.id).catch(() => {});
    if (!this.drivers.loaded()) this.drivers.load().catch(() => {});
  }

  typeLabel(t: string) {
    return SERVICE_TYPES.find((x) => x.value === t)?.label ?? t;
  }

  editService(r: ServiceRecord) {
    this.svcEditing.set(r);
    this.adding.set(true);
  }

  closeService() {
    this.adding.set(false);
    this.svcEditing.set(null);
  }

  ask(p: { kind: 'vehicle' | 'service' | 'doc'; id?: string; label: string }) {
    this.deleteError.set('');
    this.pending.set(p);
  }

  pendingTitle(p: { kind: string; label: string }) {
    return p.kind === 'vehicle' ? `Delete ${p.label}?` : p.kind === 'service' ? `Delete this ${p.label.toLowerCase()}?` : `Delete the ${p.label.toLowerCase()}?`;
  }

  pendingText(p: { kind: string }) {
    return p.kind === 'vehicle'
      ? 'The vehicle and its services, fuel fills and documents will be removed from the app, reports and alerts.'
      : p.kind === 'service'
        ? 'It will be removed from this vehicle\'s history and from your cost totals.'
        : 'Its expiry alerts and reminders will stop.';
  }

  async confirmDelete() {
    const p = this.pending();
    if (!p) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      if (p.kind === 'vehicle') {
        await this.vehicles.remove(this.id);
        this.pending.set(null);
        this.records.loadAll().catch(() => {});
        this.notify.load().catch(() => {});
        await this.router.navigateByUrl('/vehicles');
        return;
      }
      if (p.kind === 'service') {
        await this.records.remove(p.id!);
        await this.onSaved();
      } else {
        await this.docs.remove(p.id!);
        await this.docs.loadFor(this.id).catch(() => {});
        this.notify.load().catch(() => {});
      }
      this.pending.set(null);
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

  openDoc(d: VehicleDoc | null) {
    this.docEditing.set(d);
    this.docOpen.set(true);
  }

  async assignDriver(id: string) {
    await this.vehicles.update(this.id, { driver: id || null }).catch(() => {});
    await this.drivers.load().catch(() => {}); // refresh each driver's truck count
  }

  async onSaved() {
    this.adding.set(false);
    this.svcEditing.set(null);
    await this.records.loadFor(this.id).catch(() => {});
    await this.vehicles.load().catch(() => {}); // odometer may have moved
  }

  async onDocSaved() {
    this.docOpen.set(false);
    await this.docs.loadFor(this.id).catch(() => {});
  }
}