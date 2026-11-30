import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, HostListener, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDate, money } from '../../shared/format';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ServiceFormComponent } from '../vehicles/service-form.component';
import { SERVICE_TYPES, ServiceRecord, ServiceRecordService } from '../vehicles/service-record.service';
import { VehicleService } from '../vehicles/vehicle.service';

@Component({
  selector: 'app-services',
  imports: [RouterLink, IconComponent, ServiceFormComponent, ConfirmDialogComponent],
  template: `
    <header class="flex flex-wrap items-end justify-between gap-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">COSTS</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Services</h1>
        <p class="mt-3.5 text-lg text-muted">
          {{ money(totals().total) }} · {{ shown().length }} {{ shown().length === 1 ? 'job' : 'jobs' }}
          @if (vehicleId()) { for this truck } @else { across the fleet }
        </p>
      </div>
      <button type="button" (click)="start()" class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Log service</button>
    </header>

    @if (records.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved list.</div>
    }

    <div class="mt-8 flex flex-wrap items-center gap-3">
      <select [value]="vehicleId()" (change)="vehicleId.set($any($event.target).value)" aria-label="Vehicle"
              class="h-12 rounded-xl border border-line bg-card px-3.5 font-mono">
        <option value="">All vehicles</option>
        @for (v of vehicles.items(); track v.id) { <option [value]="v.id">{{ v.reg_number }}</option> }
      </select>
      <select [value]="type()" (change)="type.set($any($event.target).value)" aria-label="Service type"
              class="h-12 rounded-xl border border-line bg-card px-3.5">
        <option value="">All types</option>
        @for (t of types; track t.value) { <option [value]="t.value">{{ t.label }}</option> }
      </select>
      <div class="flex flex-wrap gap-2">
        <button type="button" (click)="year.set(null)" class="rounded-full px-4 py-2 text-sm"
                [class]="year() === null ? 'bg-ink text-white dark:bg-cream dark:text-ink' : 'border border-line text-muted'">All</button>
        @for (y of years(); track y) {
          <button type="button" (click)="year.set(y)" class="rounded-full px-4 py-2 text-sm"
                  [class]="year() === y ? 'bg-ink text-white dark:bg-cream dark:text-ink' : 'border border-line text-muted'">{{ y }}</button>
        }
      </div>
    </div>

    <section class="mt-6 overflow-hidden rounded-3xl border border-line bg-card">
      @if (!shown().length) {
        <div class="p-14 text-center">
          <div class="font-display text-4xl">No services logged</div>
          <p class="mx-auto mt-3 max-w-sm text-muted">Log each service to build the cost history for every truck.</p>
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
              <a [routerLink]="['/vehicles', r.vehicle]" class="font-mono hover:underline">{{ r.vehicle_reg }}</a>
              · {{ fmtDate(r.date) }}
              @if (r.odometer) { · {{ r.odometer.toLocaleString('en-ZA') }} km }
              · parts {{ money(r.parts_cost) }} · labour {{ money(r.labour_cost) }}
            </div>
            @if (r.attachments.length) {
              <div class="mt-2 flex flex-wrap gap-3 text-sm font-medium text-moss">
                @for (a of r.attachments; track a.id) {
                  <a [href]="a.url" target="_blank" rel="noopener" class="hover:underline">{{ a.kind === 'invoice' ? 'Labour invoice' : 'Parts receipt' }} ↗</a>
                }
              </div>
            }
          </div>
          <div class="text-right">
            <div class="whitespace-nowrap text-lg font-medium">{{ money(r.total_cost) }}</div>
            <div class="mt-1 flex justify-end gap-1">
              <button type="button" (click)="edit(r)" aria-label="Edit service" title="Edit service"
                      class="grid size-10 place-items-center rounded-xl text-muted hover:bg-line/50 hover:text-text"><app-icon name="edit" [size]="18" /></button>
              <button type="button" (click)="ask(r)" aria-label="Delete service" title="Delete service"
                      class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
            </div>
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
            <p class="mt-3 text-muted">Add a vehicle first, then you can log services for it.</p>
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

    @if (adding()) {
      <app-service-form [vehicleId]="chosen()" [odometer]="chosenOdometer()" [existing]="editingRec()"
                        (closed)="closeForm()" (saved)="onSaved()" />
    }

    @if (pending(); as r) {
      <app-confirm-dialog [title]="'Delete this ' + typeLabel(r.service_type).toLowerCase() + '?'"
        message="It will be removed from the vehicle's history and from your cost totals."
        [busy]="deleting()" [error]="deleteError()" (confirmed)="confirmDelete()" (cancelled)="pending.set(null)" />
    }
  `,
})
export class ServicesPage implements OnInit {
  records = inject(ServiceRecordService);
  vehicles = inject(VehicleService);

  money = money;
  fmtDate = fmtDate;
  types = SERVICE_TYPES;

  vehicleId = signal('');
  type = signal('');
  year = signal<number | null>(null);

  picking = signal(false);
  pick = signal('');
  adding = signal(false);
  chosen = signal('');
  editingRec = signal<ServiceRecord | null>(null);
  pending = signal<ServiceRecord | null>(null);
  deleting = signal(false);
  deleteError = signal('');

  years = computed(() =>
    [...new Set(this.records.all().map((r) => Number(r.date.slice(0, 4))))].sort((a, b) => b - a),
  );
  shown = computed(() => {
    const v = this.vehicleId(), t = this.type(), y = this.year();
    return this.records.all().filter(
      (r) => (!v || r.vehicle === v) && (!t || r.service_type === t) && (y === null || r.date.startsWith(String(y))),
    );
  });
  totals = computed(() => {
    let total = 0;
    for (const r of this.shown()) total += Number(r.total_cost);
    return { total };
  });
  chosenOdometer = computed(() => this.vehicles.items().find((v) => v.id === this.chosen())?.odometer ?? 0);

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.records.loadAll().catch(() => {});
  }

  typeLabel(t: string) {
    return SERVICE_TYPES.find((x) => x.value === t)?.label ?? t;
  }

  /** Log a service: use the vehicle filter or the only vehicle, otherwise ask which one. */
  start() {
    const only = this.vehicles.items().length === 1 ? this.vehicles.items()[0].id : '';
    const id = this.vehicleId() || only;
    if (id) { this.continueWith(id); return; }
    this.pick.set(this.vehicles.items()[0]?.id ?? '');
    this.picking.set(true);
  }

  continueWith(id: string) {
    if (!id) return;
    this.chosen.set(id);
    this.editingRec.set(null);
    this.picking.set(false);
    this.adding.set(true);
  }

  edit(r: ServiceRecord) {
    this.chosen.set(r.vehicle);
    this.editingRec.set(r);
    this.adding.set(true);
  }

  closeForm() {
    this.adding.set(false);
    this.editingRec.set(null);
  }

  async onSaved() {
    this.closeForm();
    await this.records.loadAll().catch(() => {});
    await this.vehicles.load().catch(() => {}); // odometer may have moved
  }

  ask(r: ServiceRecord) {
    this.deleteError.set('');
    this.pending.set(r);
  }

  async confirmDelete() {
    const r = this.pending();
    if (!r) return;
    this.deleting.set(true);
    try {
      await this.records.remove(r.id);
      this.pending.set(null);
      await this.records.loadAll().catch(() => {});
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
