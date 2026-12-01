import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { fmtDate, money } from '../../shared/format';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { LoaderComponent } from '../../shared/ui/loader.component';
import { VehicleService } from '../vehicles/vehicle.service';
import { FuelFormComponent } from './fuel-form.component';
import { FuelLog, FuelService } from './fuel.service';

@Component({
  selector: 'app-fuel',
  imports: [IconComponent, FuelFormComponent, ConfirmDialogComponent, LoaderComponent],
  template: `
    <header class="flex flex-wrap items-end justify-between gap-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">COSTS</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Fuel log</h1>
        <p class="mt-3.5 text-lg text-muted">
          {{ money(totals().amount) }} · {{ totals().litres.toLocaleString('en-ZA', { maximumFractionDigits: 1 }) }} L
          @if (vehicleId()) { for this truck } @else { across the fleet }
        </p>
      </div>
      <button type="button" (click)="adding.set(true)" class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Log fuel</button>
    </header>

    @if (svc.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved list.</div>
    }

    <div class="mt-8 flex flex-wrap items-center gap-3">
      <select [value]="vehicleId()" (change)="vehicleId.set($any($event.target).value)"
              class="h-12 rounded-xl border border-line bg-card px-3.5 font-mono">
        <option value="">All vehicles</option>
        @for (v of vehicles.items(); track v.id) { <option [value]="v.id">{{ v.reg_number }}</option> }
      </select>
    </div>

    <section class="mt-6 overflow-hidden rounded-3xl border border-line bg-card">
      @if (!shown().length) {
        <div class="p-14 text-center">
          @if (svc.loading()) {
            <div class="grid place-items-center"><app-loader [size]="104" label="Loading fuel log" /></div>
          } @else {
            <div class="font-display text-4xl">No fuel logged</div>
            <p class="mx-auto mt-3 max-w-sm text-muted">Log each fill to see what every truck costs to run.</p>
          }
        </div>
      }
      @for (f of shown(); track f.id) {
        <div class="flex items-center gap-5 border-b border-line px-8 py-5 last:border-b-0">
          <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted"><app-icon name="fuel" /></div>
          <div class="min-w-0 flex-1">
            <div class="text-lg">
              {{ litres(f) }} L@if (f.station) { <span class="text-muted"> · {{ f.station }}</span> }
            </div>
            <div class="mt-1 text-sm text-muted">
              <span class="font-mono">{{ f.vehicle_reg }}</span> · {{ fmtDate(f.date) }}
              @if (f.driver_name) { · {{ f.driver_name }} }
              @if (f.odometer) { · {{ f.odometer.toLocaleString('en-ZA') }} km }
              @if (f.price_per_litre) { · {{ money(f.price_per_litre) }}/L }
              @if (f.url) { · <a [href]="f.url" target="_blank" rel="noopener" class="font-medium text-moss hover:underline">Receipt ↗</a> }
            </div>
          </div>
          <div class="whitespace-nowrap text-lg font-medium">{{ money(f.amount) }}</div>
          <button type="button" (click)="edit(f)" aria-label="Edit fuel fill" title="Edit fuel fill"
                  class="grid size-10 place-items-center rounded-xl text-muted hover:bg-line/50 hover:text-text"><app-icon name="edit" [size]="18" /></button>
          <button type="button" (click)="ask(f)" aria-label="Delete fuel fill" title="Delete fuel fill"
                  class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
        </div>
      }
    </section>

    @if (adding()) {
      <app-fuel-form [presetVehicle]="vehicleId() || null" [existing]="editingFill()" (closed)="closeForm()" (saved)="onSaved()" />
    }
    @if (pending(); as f) {
      <app-confirm-dialog [title]="'Delete the ' + litres(f) + ' L fill for ' + f.vehicle_reg + '?'"
        message="It will be removed from the fuel log, efficiency figures and reports."
        [busy]="deleting()" [error]="deleteError()" (confirmed)="confirmDelete()" (cancelled)="pending.set(null)" />
    }
  `,
})
export class FuelPage implements OnInit {
  svc = inject(FuelService);
  vehicles = inject(VehicleService);

  money = money;
  fmtDate = fmtDate;
  adding = signal(false);
  editingFill = signal<FuelLog | null>(null);
  pending = signal<FuelLog | null>(null);
  deleting = signal(false);
  deleteError = signal('');
  vehicleId = signal('');

  shown = computed(() => {
    const id = this.vehicleId();
    return id ? this.svc.items().filter((f) => f.vehicle === id) : this.svc.items();
  });
  totals = computed(() => {
    let litres = 0, amount = 0;
    for (const f of this.shown()) { litres += Number(f.litres); amount += Number(f.amount); }
    return { litres, amount };
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.svc.load().catch(() => {});
  }

  litres(f: FuelLog) {
    return Number(f.litres).toLocaleString('en-ZA', { maximumFractionDigits: 1 });
  }

  edit(f: FuelLog) {
    this.editingFill.set(f);
    this.adding.set(true);
  }

  closeForm() {
    this.adding.set(false);
    this.editingFill.set(null);
  }

  async onSaved() {
    this.closeForm();
    await this.svc.load().catch(() => {});
    await this.vehicles.load().catch(() => {}); // odometer may have moved
  }

  ask(f: FuelLog) {
    this.deleteError.set('');
    this.pending.set(f);
  }

  async confirmDelete() {
    const f = this.pending();
    if (!f) return;
    this.deleting.set(true);
    try {
      await this.svc.remove(f.id);
      this.pending.set(null);
      await this.svc.load().catch(() => {});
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
}