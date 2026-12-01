import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared/ui/icon.component';
import { LoaderComponent } from '../../shared/ui/loader.component';
import { VehicleFormComponent } from './vehicle-form.component';
import { Vehicle, VehicleService } from './vehicle.service';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-vehicles',
  imports: [IconComponent, VehicleFormComponent, RouterLink, LoaderComponent],
  template: `
    <header class="flex flex-wrap items-end justify-between gap-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">FLEET</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Vehicles</h1>
        <p class="mt-3.5 text-lg text-muted">
          {{ svc.items().length }}
          @if (limit() !== null) { of {{ limit() }} }
          vehicles on your plan
        </p>
      </div>
      <button type="button" (click)="adding.set(true)"
              class="rounded-[14px] bg-moss px-6 py-3.5 text-base font-medium text-white">+ Add vehicle</button>
    </header>

    @if (svc.offline()) {
      <div class="mt-6 rounded-xl bg-soon-bg px-4 py-3 text-sm text-soon-fg">You're offline. Showing the last saved list.</div>
    }

    <div class="mt-8 flex h-12 max-w-md items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 text-muted">
      <app-icon name="search" [size]="18" />
      <input type="search" placeholder="Search registration, make or model" [value]="query()"
             (input)="query.set($any($event.target).value)"
             class="h-full flex-1 bg-transparent text-text outline-none placeholder:text-muted" />
    </div>

    <section class="mt-6 overflow-hidden rounded-3xl border border-line bg-card">
      @if (svc.loading() && !svc.items().length) {
        <div class="grid place-items-center p-14"><app-loader [size]="104" label="Loading vehicles" /></div>
      } @else if (!svc.items().length) {
        <div class="p-14 text-center">
          <div class="font-display text-4xl">No vehicles yet</div>
          <p class="mx-auto mt-3 max-w-sm text-muted">Add your first truck to start tracking services, fuel and documents.</p>
          <button type="button" (click)="adding.set(true)" class="mt-6 rounded-[14px] bg-moss px-6 py-3 font-medium text-white">+ Add vehicle</button>
        </div>
      } @else if (!filtered().length) {
        <div class="p-10 text-center text-muted">No vehicles match "{{ query() }}".</div>
      } @else {
        @for (v of filtered(); track v.id) {
                 <a [routerLink]="['/vehicles', v.id]" class="flex items-center gap-5 border-b border-line px-8 py-5 last:border-b-0 hover:bg-line/30">
            <div class="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-line/60 text-muted">
              <app-icon name="veh" />
              @if (v.primary_photo_url) {
                <img [src]="v.primary_photo_url" alt="" loading="lazy" (error)="$any($event.target).remove()"
                     class="absolute inset-0 size-full object-cover" />
              }
            </div>
            <div class="min-w-0 flex-1">
              <div class="font-mono text-lg font-medium">{{ v.reg_number }}</div>
              <div class="mt-0.5 truncate text-sm text-muted">{{ label(v) }}</div>
            </div>
            <div class="hidden text-right sm:block">
              <div class="font-mono text-base">{{ v.odometer.toLocaleString('en-ZA') }} km</div>
              <div class="mt-0.5 text-sm text-muted">odometer</div>
            </div>
        </a>
        }
      }
    </section>

    @if (adding()) {
      <app-vehicle-form (closed)="adding.set(false)" (saved)="adding.set(false)" />
    }
  `,
})
export class VehiclesPage implements OnInit {
  svc = inject(VehicleService);
  private auth = inject(AuthService);

  adding = signal(false);
  query = signal('');
  limit = computed(() => this.auth.membership()?.subscription?.plan?.max_vehicles ?? null);

  filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.svc.items();
    return this.svc.items().filter((v) =>
      [v.reg_number, v.name, v.make, v.model, v.vin].join(' ').toLowerCase().includes(q),
    );
  });

  ngOnInit() {
    this.svc.load().catch(() => {});
  }

  label(v: Vehicle) {
    return [v.name, v.year, v.make, v.model].filter((x) => !!x).join(' · ') || 'No details yet';
  }
}