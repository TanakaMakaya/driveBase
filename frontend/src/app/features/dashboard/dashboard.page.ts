import { Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';
import { fmtDate, money } from '../../shared/format';
import { IconComponent } from '../../shared/ui/icon.component';
import { SERVICE_TYPES, ServiceRecordService } from '../vehicles/service-record.service';
import { VehicleService } from '../vehicles/vehicle.service';

const SERVICE_DUE_DAYS = 180;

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

    @if (records.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved data.</div>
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
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">MAINTENANCE · {{ monthLabel }}</div>
        <div class="font-display text-5xl leading-none">{{ money(month().total) }}</div>
        <div class="text-[15px] text-muted">{{ month().count }} {{ month().count === 1 ? 'job' : 'jobs' }} logged</div>
      </div>
      <div class="flex flex-col gap-2.5 bg-card px-8 py-7">
        <div class="text-[13px] font-medium tracking-[.16em] text-muted">MAINTENANCE · {{ year }}</div>
        <div class="font-display text-5xl leading-none">{{ money(ytd().total) }}</div>
        <div class="text-[15px] text-muted">parts {{ money(ytd().parts) }} · labour {{ money(ytd().labour) }}</div>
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
        <p class="mx-auto mt-3 max-w-md text-muted">Add a truck, then log its services, costs and documents. This page fills in as you go.</p>
        <a routerLink="/vehicles" class="mt-6 inline-block rounded-[14px] bg-moss px-6 py-3 font-medium text-white">Go to vehicles</a>
      </section>
    } @else {
      <section class="mt-8 flex flex-wrap items-start gap-7">
        <div class="min-w-0 flex-[3_1_480px] overflow-hidden rounded-3xl border border-line bg-card">
          <div class="flex items-center justify-between border-b border-line px-8 py-6">
            <h2 class="text-[15px] font-semibold tracking-[.18em]">RECENT SERVICES</h2>
          </div>
          @if (!recent().length) {
            <div class="p-10 text-center text-muted">No services logged yet.</div>
          }
          @for (r of recent(); track r.id) {
            <a [routerLink]="['/vehicles', r.vehicle]" class="flex items-center gap-5 border-b border-line px-8 py-5 last:border-b-0 hover:bg-line/30">
              <div class="grid size-12 shrink-0 place-items-center rounded-full bg-line/60 text-muted"><app-icon name="svc" /></div>
              <div class="min-w-0 flex-1">
                <div class="truncate text-lg">{{ typeLabel(r.service_type) }}@if (r.supplier) { · {{ r.supplier }} }</div>
                <div class="mt-1 text-sm text-muted"><span class="font-mono">{{ r.vehicle_reg }}</span> · {{ fmtDate(r.date) }}</div>
              </div>
              <div class="whitespace-nowrap text-lg font-medium">{{ money(r.total_cost) }}</div>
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
        <div class="flex items-center justify-between border-b border-line px-8 py-6">
          <h2 class="text-[15px] font-semibold tracking-[.18em]">COST BY VEHICLE · {{ year }}</h2>
        </div>
        @if (!byVehicle().length) {
          <div class="p-10 text-center text-muted">Costs appear here once you log services.</div>
        }
        <div class="grid gap-x-12 px-8 py-2 md:grid-cols-2">
          @for (c of byVehicle(); track c.id) {
            <a [routerLink]="['/vehicles', c.id]" class="flex items-center justify-between gap-4 border-b border-line py-4 hover:opacity-80">
              <div class="min-w-0">
                <div class="truncate text-lg">{{ c.name }}</div>
                <div class="mt-0.5 font-mono text-sm text-muted">{{ c.reg }}</div>
              </div>
              <div class="font-display text-3xl">{{ money(c.total) }}</div>
            </a>
          }
        </div>
      </section>
    }
  `,
})
export class DashboardPage implements OnInit {
  auth = inject(AuthService);
  vehicles = inject(VehicleService);
  records = inject(ServiceRecordService);
  notify = inject(NotificationService);

  money = money;
  fmtDate = fmtDate;
  dueDays = SERVICE_DUE_DAYS;

  private today = new Date();
  private ym = this.today.toLocaleDateString('en-CA').slice(0, 7);
  year = this.today.getFullYear();
  monthLabel = this.today.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }).toUpperCase();

  limit = computed(() => this.auth.membership()?.subscription?.plan?.max_vehicles ?? null);

  private sum(list: { parts_cost: string; labour_cost: string }[]) {
    let parts = 0, labour = 0;
    for (const r of list) { parts += Number(r.parts_cost); labour += Number(r.labour_cost); }
    return { parts, labour, total: parts + labour, count: list.length };
  }
  month = computed(() => this.sum(this.records.all().filter((r) => r.date.startsWith(this.ym))));
  ytd = computed(() => this.sum(this.records.all().filter((r) => r.date.startsWith(String(this.year)))));
  recent = computed(() => this.records.all().slice(0, 6));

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
    const totals = new Map<string, number>();
    for (const r of this.records.all()) {
      if (!r.date.startsWith(String(this.year))) continue;
      totals.set(r.vehicle, (totals.get(r.vehicle) ?? 0) + Number(r.total_cost));
    }
    return this.vehicles.items()
      .filter((v) => totals.has(v.id))
      .map((v) => ({ id: v.id, reg: v.reg_number, name: v.name || v.reg_number, total: totals.get(v.id)! }))
      .sort((a, b) => b.total - a.total);
  });

  ngOnInit() {
    if (!this.vehicles.loaded()) this.vehicles.load().catch(() => {});
    this.records.loadAll().catch(() => {});
    this.notify.load().catch(() => {});
  }

  typeLabel(t: string) {
    return SERVICE_TYPES.find((x) => x.value === t)?.label ?? t;
  }

  docLabel(title: string) {
    return title.replace(/ (expired|expires)$/, '');
  }
}