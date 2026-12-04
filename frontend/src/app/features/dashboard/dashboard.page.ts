import { Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';
import { fmtDate, money } from '../../shared/format';
import { IconComponent } from '../../shared/ui/icon.component';
import { FuelService } from '../fuel/fuel.service';
import { TripService } from '../trips/trip.service';
import { SERVICE_TYPES, ServiceRecordService } from '../vehicles/service-record.service';
import { VehicleService } from '../vehicles/vehicle.service';

const SERVICE_DUE_DAYS = 180;

interface Activity {
  id: string; kind: 'service' | 'fuel'; vehicle: string; reg: string;
  title: string; date: string; created: string; amount: number;
}

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, IconComponent],
  template: `
    <header>
      <div class="text-[13px] font-medium tracking-[.2em] text-muted">DASHBOARD</div>
      <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Fleet overview</h1>
      <p class="mt-3.5 max-w-xl text-lg text-muted">
        Hi {{ auth.user()?.first_name }}. Here is what your fleet has cost and what needs attention.
      </p>
    </header>

    @if (vehicles.loaded() && vehicles.items().length === 0) {
      <section class="mt-8 rounded-3xl border border-line bg-card p-8">
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">WELCOME</div>
        <h2 class="mt-2 font-display text-4xl leading-none">Let's set up your fleet</h2>
        <p class="mt-3 max-w-xl text-muted">Add your first vehicle, then record fuel, services and document expiry dates. The getting started guide walks you through it.</p>
        <div class="mt-5 flex flex-wrap gap-3">
          <a routerLink="/vehicles" class="rounded-lg bg-moss px-5 py-2.5 text-sm font-semibold text-white">Add a vehicle</a>
          <a routerLink="/help" class="rounded-lg border border-line px-5 py-2.5 text-sm font-semibold">Getting started guide</a>
        </div>
      </section>
    }

    @if (records.offline() || fuel.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved data.</div>
    }

    @if (vehicles.items().length) {
      <section class="mt-8 overflow-hidden rounded-3xl bg-moss p-8 text-white shadow-lg">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div class="text-[13px] font-medium tracking-[.2em] text-white/70">TODAY</div>
            <h2 class="mt-1.5 font-display text-4xl leading-none">{{ todayLabel }}</h2>
          </div>
          <a routerLink="/trips" class="rounded-xl bg-white/15 px-4 py-2.5 text-sm font-medium hover:bg-white/25">Open logbook</a>
        </div>

        <div class="mt-7 grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-5">
          <div>
            <div class="font-display text-6xl leading-none">{{ daily().trips }}</div>
            <div class="mt-2 text-sm text-white/75">{{ daily().trips === 1 ? 'trip' : 'trips' }} today</div>
          </div>
          <div>
            <div class="font-display text-6xl leading-none">{{ daily().tonnage.toLocaleString('en-ZA', { maximumFractionDigits: 1 }) }}<span class="ml-1 text-3xl">t</span></div>
            <div class="mt-2 text-sm text-white/75">tonnage moved</div>
          </div>
          <div>
            <div class="font-display text-6xl leading-none">{{ daily().km.toLocaleString('en-ZA') }}<span class="ml-1 text-3xl">km</span></div>
            <div class="mt-2 text-sm text-white/75">driven</div>
          </div>
          <div>
            <div class="font-display text-6xl leading-none">{{ daily().onRoad }}</div>
            <div class="mt-2 text-sm text-white/75">on the road now</div>
          </div>
          <div>
            <div class="font-display text-6xl leading-none">{{ daily().litres.toLocaleString('en-ZA', { maximumFractionDigits: 0 }) }}<span class="ml-1 text-3xl">L</span></div>
            <div class="mt-2 text-sm text-white/75">fuel logged</div>
          </div>
        </div>

        @if (daily().trucks.length) {
          <div class="mt-7 flex flex-wrap gap-2.5 border-t border-white/20 pt-5">
            @for (r of daily().trucks; track r.id) {
              <a [routerLink]="['/vehicles', r.id]" class="flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-sm hover:bg-white/25">
                <span class="font-mono font-medium">{{ r.reg }}</span>
                <span class="text-white/80">{{ r.trips }} {{ r.trips === 1 ? 'trip' : 'trips' }}@if (r.tonnage) { · {{ r.tonnage.toLocaleString('en-ZA', { maximumFractionDigits: 1 }) }} t }</span>
                @if (r.onRoad) { <span class="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-moss">On the road</span> }
              </a>
            }
          </div>
        } @else {
          <p class="mt-7 border-t border-white/20 pt-5 text-sm text-white/80">No trips logged today yet. Log the first one in the logbook.</p>
        }
      </section>
    }

    <section class="mt-8 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
      <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">VEHICLES IN FLEET</div>
        <div class="font-display text-6xl leading-none">{{ vehicles.items().length }}</div>
        <div class="text-[15px] text-muted">
          @if (limit() !== null) { of {{ limit() }} on your plan } @else { unlimited on your plan }
        </div>
      </div>
      <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">FUEL · {{ monthLabel }}</div>
        <div class="font-display text-5xl leading-none">{{ money(fuelMonth().amount) }}</div>
        <div class="text-[15px] text-muted">{{ fuelMonth().litres.toLocaleString('en-ZA', { maximumFractionDigits: 0 }) }} L logged</div>
      </div>
      <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">MAINTENANCE · {{ monthLabel }}</div>
        <div class="font-display text-5xl leading-none">{{ money(month().total) }}</div>
        <div class="text-[15px] text-muted">{{ month().count }} {{ month().count === 1 ? 'job' : 'jobs' }} completed</div>
      </div>
      <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">DOCUMENTS EXPIRING</div>
        <div class="font-display text-6xl leading-none">{{ notify.count() }}</div>
        <div class="text-[15px] text-muted">
          @if (notify.overdue().length) { {{ notify.overdue().length }} overdue · }
          within the next 30 days
        </div>
      </div>
    </section>

    @if (!vehicles.items().length && vehicles.loaded()) {
      <section class="mt-8 rounded-3xl border border-line bg-card p-14 text-center">
        <div class="font-display text-4xl">Start with your first vehicle</div>
        <p class="mx-auto mt-3 max-w-md text-muted">Add a truck, then log its fuel, services and documents. This page fills in as you go.</p>
        <a routerLink="/vehicles" class="mt-6 inline-block rounded-[14px] bg-moss px-6 py-3 font-medium text-white">Go to vehicles</a>
      </section>
    } @else {
      <section class="mt-8 flex flex-wrap items-start gap-7">
        <div class="min-w-0 flex-[3_1_480px] overflow-hidden rounded-3xl border border-line bg-card">
          <div class="flex items-center justify-between border-b border-line px-8 py-6">
            <h2 class="text-[15px] font-semibold tracking-[.18em]">RECENT ACTIVITY</h2>
          </div>
          @if (!recent().length) {
            <div class="p-10 text-center text-muted">Nothing logged yet. Log a fuel fill or a service to get started.</div>
          }
          @for (a of recent(); track a.id) {
            <a [routerLink]="['/vehicles', a.vehicle]" class="flex items-center gap-5 border-b border-line px-8 py-5 last:border-b-0 hover:bg-line/30">
              <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted">
                <app-icon [name]="a.kind === 'fuel' ? 'fuel' : 'svc'" />
              </div>
              <div class="min-w-0 flex-1">
                <div class="truncate text-lg">{{ a.title }}</div>
                <div class="mt-1 text-sm text-muted"><span class="font-mono">{{ a.reg }}</span> · {{ fmtDate(a.date) }}</div>
              </div>
              <div class="whitespace-nowrap text-lg font-medium">{{ money(a.amount) }}</div>
            </a>
          }
        </div>

        <div class="flex min-w-0 flex-[2_1_340px] flex-col gap-7">
          <div class="overflow-hidden rounded-3xl border border-line bg-card">
            <div class="border-b border-line px-8 py-6">
              <h2 class="text-[15px] font-semibold tracking-[.18em]">EXPIRING DOCUMENTS</h2>
            </div>
            @if (!notify.count()) {
              <div class="p-10 text-center text-muted">Every document is in date.</div>
            }
            @for (n of notify.items(); track n.id) {
              <a [routerLink]="['/vehicles', n.vehicle]" class="flex items-center justify-between gap-3 border-b border-line px-8 py-5 last:border-b-0 hover:bg-line/30">
                <div class="min-w-0">
                  <div class="text-lg">{{ docLabel(n.title) }}</div>
                  <div class="mt-1 font-mono text-sm text-muted">{{ n.vehicle_reg }}</div>
                </div>
                @if (n.level === 'overdue') {
                  <span class="whitespace-nowrap rounded-full bg-over-bg px-3.5 py-1.5 text-sm font-medium text-over-fg">● {{ notify.when(n) }}</span>
                } @else {
                  <span class="whitespace-nowrap rounded-full bg-soon-bg px-3.5 py-1.5 text-sm font-medium text-soon-fg">● {{ notify.when(n) }}</span>
                }
              </a>
            }
            <div class="bg-bg/60 px-8 py-5 text-[15px] leading-relaxed text-muted">
              An expired disc or lapsed insurance can ground a truck. Clear these first.
            </div>
          </div>

          <div class="overflow-hidden rounded-3xl border border-line bg-card">
            <div class="border-b border-line px-8 py-6">
              <h2 class="text-[15px] font-semibold tracking-[.18em]">SERVICE DUE</h2>
            </div>
            @if (!attention().length) {
              <div class="p-10 text-center text-muted">Every vehicle has a recent service.</div>
            }
            @for (a of attention(); track a.id) {
              <a [routerLink]="['/vehicles', a.id]" class="flex items-center justify-between gap-3 border-b border-line px-8 py-5 last:border-b-0 hover:bg-line/30">
                <div class="min-w-0">
                  <div class="text-lg">Service</div>
                  <div class="mt-1 font-mono text-sm text-muted">{{ a.reg }}</div>
                </div>
                @if (a.days === null) {
                  <span class="whitespace-nowrap text-sm text-muted">No service logged</span>
                } @else {
                  <span class="whitespace-nowrap rounded-full bg-soon-bg px-3.5 py-1.5 text-sm font-medium text-soon-fg">● {{ a.days }}d since service</span>
                }
              </a>
            }
            <div class="bg-bg/60 px-8 py-5 text-[15px] leading-relaxed text-muted">
              No general service or oil change in the last {{ dueDays }} days.
            </div>
          </div>
        </div>
      </section>

      <section class="mt-8 overflow-hidden rounded-3xl border border-line bg-card">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-8 py-6">
          <h2 class="text-[15px] font-semibold tracking-[.18em]">RUNNING COST BY VEHICLE · {{ year }}</h2>
          <span class="text-sm text-muted">fuel + maintenance</span>
        </div>
        @if (!byVehicle().length) {
          <div class="p-10 text-center text-muted">Costs appear here once you log fuel or services.</div>
        }
        @for (c of byVehicle(); track c.id) {
          <a [routerLink]="['/vehicles', c.id]" class="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-8 py-5 last:border-b-0 hover:bg-line/30">
            <div class="min-w-0 flex-1 basis-48">
              <div class="truncate text-lg">{{ c.name }}</div>
              <div class="mt-0.5 font-mono text-sm text-muted">{{ c.reg }}</div>
            </div>
            <div class="text-sm text-muted">
              fuel {{ money(c.fuel) }} · maintenance {{ money(c.maintenance) }}
            </div>
            <div class="w-28 text-right text-sm">
              @if (c.l100 !== null) {
                <span class="font-mono text-base">{{ c.l100.toFixed(1) }}</span> <span class="text-muted">L/100 km</span>
              } @else {
                <span class="text-muted">no efficiency yet</span>
              }
            </div>
            <div class="w-36 text-right font-display text-3xl">{{ money(c.total) }}</div>
          </a>
        }
        <div class="bg-bg/60 px-8 py-5 text-[15px] leading-relaxed text-muted">
          L/100 km needs at least two fills with an odometer reading. Fill the tank each time for the most accurate figure.
        </div>
      </section>
    }
  `,
})
export class DashboardPage implements OnInit {
  auth = inject(AuthService);
  vehicles = inject(VehicleService);
  records = inject(ServiceRecordService);
  fuel = inject(FuelService);
  trips = inject(TripService);
  notify = inject(NotificationService);

  money = money;
  fmtDate = fmtDate;
  dueDays = SERVICE_DUE_DAYS;

  private today = new Date();
  private ym = this.today.toLocaleDateString('en-CA').slice(0, 7);
  year = this.today.getFullYear();
  monthLabel = this.today.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }).toUpperCase();

  limit = computed(() => this.auth.membership()?.subscription?.plan?.max_vehicles ?? null);

  month = computed(() => {
    const list = this.records.all().filter((r) => r.date.startsWith(this.ym));
    return { total: list.reduce((s, r) => s + Number(r.total_cost), 0), count: list.length };
  });

  fuelMonth = computed(() => {
    let litres = 0, amount = 0;
    for (const f of this.fuel.items()) {
      if (!f.date.startsWith(this.ym)) continue;
      litres += Number(f.litres);
      amount += Number(f.amount);
    }
    return { litres, amount };
  });

  recent = computed<Activity[]>(() => {
    const list: Activity[] = [
      ...this.records.all().map((r) => ({
        id: 's' + r.id, kind: 'service' as const, vehicle: r.vehicle, reg: r.vehicle_reg,
        title: this.typeLabel(r.service_type) + (r.supplier ? ' · ' + r.supplier : ''),
        date: r.date, created: r.created_at, amount: Number(r.total_cost),
      })),
      ...this.fuel.items().map((f) => ({
        id: 'f' + f.id, kind: 'fuel' as const, vehicle: f.vehicle, reg: f.vehicle_reg,
        title: Number(f.litres).toLocaleString('en-ZA', { maximumFractionDigits: 1 }) + ' L' + (f.station ? ' · ' + f.station : ''),
        date: f.date, created: f.created_at, amount: Number(f.amount),
      })),
    ];
    return list.sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created)).slice(0, 6);
  });

  attention = computed(() => {
    const out: { id: string; reg: string; days: number | null }[] = [];
    for (const v of this.vehicles.items()) {
      const last = this.records.all().find(
        (r) => r.vehicle === v.id && (r.service_type === 'general_service' || r.service_type === 'oil_change'),
      );
      if (!last) { out.push({ id: v.id, reg: v.reg_number, days: null }); continue; }
      const days = Math.floor((this.today.getTime() - new Date(last.date + 'T00:00:00').getTime()) / 86_400_000);
      if (days > SERVICE_DUE_DAYS) out.push({ id: v.id, reg: v.reg_number, days });
    }
    return out.sort((a, b) => (b.days ?? 99999) - (a.days ?? 99999)).slice(0, 6);
  });

  byVehicle = computed(() => {
    const y = String(this.year);
    const rows = this.vehicles.items().map((v) => {
      const maintenance = this.records.all()
        .filter((r) => r.vehicle === v.id && r.date.startsWith(y))
        .reduce((s, r) => s + Number(r.total_cost), 0);
      const fills = this.fuel.items().filter((f) => f.vehicle === v.id && f.date.startsWith(y));
      const fuelCost = fills.reduce((s, f) => s + Number(f.amount), 0);
      return {
        id: v.id, reg: v.reg_number, name: v.name || v.reg_number,
        maintenance, fuel: fuelCost, total: maintenance + fuelCost, l100: this.l100(fills),
      };
    });
    return rows.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  });

  readonly todayLabel = new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });

  /** Everything the fleet did today: trips started, tonnage, km finished today, trucks still out, fuel. */
  daily = computed(() => {
    const d = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in the person's own time zone
    const all = this.trips.items();
    const started = all.filter((t) => t.date === d);
    const out = all.filter((t) => t.status === 'on_the_road');
    const byTruck = new Map<string, { id: string; reg: string; trips: number; tonnage: number; onRoad: boolean }>();
    const row = (t: { vehicle: string; vehicle_reg: string }) => {
      let r = byTruck.get(t.vehicle);
      if (!r) { r = { id: t.vehicle, reg: t.vehicle_reg, trips: 0, tonnage: 0, onRoad: false }; byTruck.set(t.vehicle, r); }
      return r;
    };
    for (const t of started) { const r = row(t); r.trips++; r.tonnage += Number(t.tonnage ?? 0); }
    for (const t of out) row(t).onRoad = true;
    return {
      trips: started.length,
      tonnage: started.reduce((s, t) => s + Number(t.tonnage ?? 0), 0),
      km: all.filter((t) => t.end_date === d).reduce((s, t) => s + (t.distance ?? 0), 0),
      onRoad: out.length,
      litres: this.fuel.items().filter((f) => f.date === d).reduce((s, f) => s + Number(f.litres), 0),
      trucks: [...byTruck.values()].sort((a, b) => b.tonnage - a.tonnage || b.trips - a.trips).slice(0, 8),
    };
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.trips.load().catch(() => {});
    this.records.loadAll().catch(() => {});
    this.fuel.load().catch(() => {});
    this.notify.load().catch(() => {});
  }

  /** Litres per 100 km from fills with odometer readings: the first fill only marks the start. */
  private l100(fills: { odometer: number | null; litres: string }[]): number | null {
    const withOdo = fills.filter((f) => f.odometer).sort((a, b) => a.odometer! - b.odometer!);
    if (withOdo.length < 2) return null;
    const distance = withOdo[withOdo.length - 1].odometer! - withOdo[0].odometer!;
    if (distance <= 0) return null;
    const litres = withOdo.slice(1).reduce((s, f) => s + Number(f.litres), 0);
    return (litres / distance) * 100;
  }

  typeLabel(t: string) {
    return SERVICE_TYPES.find((x) => x.value === t)?.label ?? t;
  }

  docLabel(title: string) {
    return title.replace(/ (expired|expires)$/, '');
  }
}