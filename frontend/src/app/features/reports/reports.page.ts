import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';
import { ExportMenuComponent } from './export-menu.component';

interface VehicleOpt { id: string; reg_number: string; name?: string; }

@Component({
  selector: 'app-reports-page',
  standalone: true,
  imports: [ExportMenuComponent],
  template: `
    <div class="max-w-3xl space-y-6">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">INSIGHT</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Fleet reports</h1>
        <p class="mt-3.5 max-w-xl text-lg text-muted">Download running costs and document status as PDF or Excel.</p>
      </div>

      <section class="rounded-3xl border border-line bg-card p-7">
        <h2 class="text-[13px] font-semibold uppercase tracking-[.16em]">Fleet report</h2>
        <p class="mb-4 mt-1 text-sm text-muted">
          Fuel, parts and labour for every vehicle, with totals, plus documents that are overdue or due soon.
        </p>
        <app-export-menu kind="fleet" />
      </section>

      <section class="rounded-3xl border border-line bg-card p-7">
        <h2 class="text-[13px] font-semibold uppercase tracking-[.16em]">Vehicle report</h2>
        <p class="mb-4 mt-1 text-sm text-muted">Every service, fuel fill and document for one vehicle.</p>
        <select
          class="mb-3 h-9 w-full max-w-xs rounded-lg border border-line bg-bg px-2.5 text-sm text-text"
          aria-label="Vehicle"
          (change)="pick($any($event.target).value)"
        >
          <option value="">Choose a vehicle…</option>
          @for (v of vehicles(); track v.id) {
            <option [value]="v.id">{{ v.reg_number }}{{ v.name ? ' · ' + v.name : '' }}</option>
          }
        </select>
        <app-export-menu kind="vehicle" [vehicleId]="vehicleId()" [reg]="reg()" />
      </section>
    </div>
  `,
})
export class ReportsPage implements OnInit {
  private http = inject(HttpClient);
  vehicles = signal<VehicleOpt[]>([]);
  vehicleId = signal('');
  reg = signal('');

  async ngOnInit() {
    try {
      let url: string | null = `${API_URL}/vehicles/`;
      const all: VehicleOpt[] = [];
      while (url) {
        const page: { results: VehicleOpt[]; next: string | null } = await firstValueFrom(this.http.get<any>(url));
        all.push(...page.results);
        url = page.next;
      }
      this.vehicles.set(all);
    } catch { /* offline: the fleet report card still shows */ }
  }

  pick(id: string) {
    this.vehicleId.set(id);
    this.reg.set(this.vehicles().find((v) => v.id === id)?.reg_number ?? '');
  }
}
