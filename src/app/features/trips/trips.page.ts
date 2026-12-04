import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { fmtDate } from '../../shared/format';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { LoaderComponent } from '../../shared/ui/loader.component';
import { VehicleService } from '../vehicles/vehicle.service';
import { TripCompleteComponent } from './trip-complete.component';
import { TripFormComponent } from './trip-form.component';
import { Trip, TripService } from './trip.service';

type Filter = 'all' | 'on_the_road' | 'completed';

@Component({
  selector: 'app-trips',
  imports: [IconComponent, LoaderComponent, ConfirmDialogComponent, TripFormComponent, TripCompleteComponent],
  template: `
    <header class="flex flex-wrap items-end justify-between gap-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">LOGBOOK</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Trips</h1>
        <p class="mt-3.5 text-lg text-muted">
          {{ totals().count }} {{ totals().count === 1 ? 'trip' : 'trips' }}
          · {{ totals().tonnage.toLocaleString('en-ZA', { maximumFractionDigits: 1 }) }} t
          · {{ totals().km.toLocaleString('en-ZA') }} km
        </p>
      </div>
      <button type="button" (click)="adding.set(true)" class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Log trip</button>
    </header>

    @if (svc.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved trips.</div>
    }

    <div class="mt-8 flex flex-wrap items-center gap-3">
      <select [value]="vehicleId()" (change)="vehicleId.set($any($event.target).value)"
              class="h-12 rounded-xl border border-line bg-card px-3.5 font-mono">
        <option value="">All vehicles</option>
        @for (v of vehicles.items(); track v.id) { <option [value]="v.id">{{ v.reg_number }}</option> }
      </select>
      <div class="flex overflow-hidden rounded-xl border border-line bg-card text-sm font-medium">
        @for (f of filters; track f.value) {
          <button type="button" (click)="filter.set(f.value)"
                  [class]="'px-4 py-3 ' + (filter() === f.value ? 'bg-moss text-white' : 'text-muted hover:bg-line/40')">
            {{ f.label }}@if (f.value === 'on_the_road' && onRoadCount()) { <span class="ml-1.5 opacity-80">{{ onRoadCount() }}</span> }
          </button>
        }
      </div>
    </div>

    <section class="mt-6 overflow-hidden rounded-3xl border border-line bg-card">
      @if (!shown().length) {
        <div class="p-14 text-center">
          @if (svc.loading()) {
            <div class="grid place-items-center"><app-loader [size]="104" label="Loading trips" /></div>
          } @else if (!svc.items().length) {
            <div class="font-display text-4xl">No trips logged yet</div>
            <p class="mx-auto mt-3 max-w-sm text-muted">Log each trip with where it went, what it carried and the odometer readings, and the logbook builds itself.</p>
            <button type="button" (click)="adding.set(true)" class="mt-6 rounded-[14px] bg-moss px-6 py-3 font-medium text-white">+ Log trip</button>
          } @else {
            <div class="font-display text-3xl">No trips match</div>
            <p class="mt-2 text-muted">Try another vehicle or filter.</p>
          }
        </div>
      }
      @for (t of shown(); track t.id) {
        <div class="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-8 py-5 last:border-b-0">
          <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted"><app-icon name="route" /></div>
          <div class="min-w-0 flex-1 basis-64">
            <div class="truncate text-lg font-medium">{{ t.origin }} <span class="text-muted">→</span> {{ t.destination }}</div>
            <div class="mt-1 text-sm text-muted">
              <span class="font-mono">{{ t.vehicle_reg }}</span> · {{ fmtDate(t.date) }}
              @if (t.driver_name) { · {{ t.driver_name }} }
              @if (t.cargo) { · {{ t.cargo }} }
              @if (t.customer) { · {{ t.customer }} }
              @if (t.reference) { · <span class="font-mono">{{ t.reference }}</span> }
            </div>
            @if (t.notes) { <div class="mt-1 line-clamp-1 text-sm text-muted">{{ t.notes }}</div> }
          </div>
          <div class="text-right">
            @if (t.tonnage) { <div class="text-lg font-medium">{{ tons(t) }} t</div> }
            @if (t.status === 'completed') {
              <div class="mt-0.5 font-mono text-sm text-muted">{{ t.distance!.toLocaleString('en-ZA') }} km</div>
            } @else {
              <div class="mt-0.5 inline-block rounded-full bg-soon-bg px-2.5 py-0.5 text-xs font-medium text-soon-fg">On the road</div>
            }
          </div>
          @if (t.status === 'on_the_road') {
            <button type="button" (click)="completing.set(t)"
                    class="inline-flex items-center gap-1.5 rounded-xl border border-moss px-3.5 py-2 text-sm font-medium text-moss hover:bg-moss hover:text-white">
              <app-icon name="check" [size]="16" /> Complete
            </button>
          }
          <button type="button" (click)="edit(t)" aria-label="Edit trip" title="Edit trip"
                  class="grid size-10 place-items-center rounded-xl text-muted hover:bg-line/50 hover:text-text"><app-icon name="edit" [size]="18" /></button>
          <button type="button" (click)="ask(t)" aria-label="Delete trip" title="Delete trip"
                  class="grid size-10 place-items-center rounded-xl text-muted hover:bg-over-bg hover:text-over-fg"><app-icon name="trash" [size]="18" /></button>
        </div>
      }
    </section>

    @if (adding()) {
      <app-trip-form [presetVehicle]="vehicleId() || null" [existing]="editingTrip()" (closed)="closeForm()" (saved)="onSaved()" />
    }
    @if (completing(); as t) {
      <app-trip-complete [trip]="t" (closed)="completing.set(null)" (saved)="onCompleted()" />
    }
    @if (pending(); as t) {
      <app-confirm-dialog [title]="'Delete the trip to ' + t.destination + '?'"
        message="It will be removed from the logbook and the totals."
        [busy]="deleting()" [error]="deleteError()" (confirmed)="confirmDelete()" (cancelled)="pending.set(null)" />
    }
  `,
})
export class TripsPage implements OnInit {
  svc = inject(TripService);
  vehicles = inject(VehicleService);

  fmtDate = fmtDate;
  readonly filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'on_the_road', label: 'On the road' },
    { value: 'completed', label: 'Completed' },
  ];

  adding = signal(false);
  editingTrip = signal<Trip | null>(null);
  completing = signal<Trip | null>(null);
  pending = signal<Trip | null>(null);
  deleting = signal(false);
  deleteError = signal('');
  vehicleId = signal('');
  filter = signal<Filter>('all');

  shown = computed(() => {
    const id = this.vehicleId();
    const f = this.filter();
    return this.svc.items().filter((t) => (!id || t.vehicle === id) && (f === 'all' || t.status === f));
  });
  onRoadCount = computed(() => {
    const id = this.vehicleId();
    return this.svc.items().filter((t) => t.status === 'on_the_road' && (!id || t.vehicle === id)).length;
  });
  totals = computed(() => {
    let tonnage = 0, km = 0;
    const list = this.shown();
    for (const t of list) { tonnage += Number(t.tonnage ?? 0); km += t.distance ?? 0; }
    return { count: list.length, tonnage, km };
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.svc.load().catch(() => {});
  }

  tons(t: Trip) {
    return Number(t.tonnage).toLocaleString('en-ZA', { maximumFractionDigits: 2 });
  }

  edit(t: Trip) {
    this.editingTrip.set(t);
    this.adding.set(true);
  }

  closeForm() {
    this.adding.set(false);
    this.editingTrip.set(null);
  }

  async onSaved() {
    this.closeForm();
    await this.svc.load().catch(() => {});
    await this.vehicles.load().catch(() => {}); // the truck's odometer may have moved
  }

  async onCompleted() {
    this.completing.set(null);
    await this.svc.load().catch(() => {});
    await this.vehicles.load().catch(() => {});
  }

  ask(t: Trip) {
    this.deleteError.set('');
    this.pending.set(t);
  }

  async confirmDelete() {
    const t = this.pending();
    if (!t) return;
    this.deleting.set(true);
    try {
      await this.svc.remove(t.id);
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
