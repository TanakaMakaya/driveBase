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
    <div class="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 class="text-2xl font-semibold">Reports</h1>
        <p class="mt-1 text-sm text-neutral-500">Download running costs and document status as PDF or Excel.</p>
      </div>

      <section class="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
        <h2 class="font-semibold">Fleet report</h2>
        <p class="mb-4 mt-1 text-sm text-neutral-500">
          Fuel, parts and labour for every vehicle, with totals, plus documents that are overdue or due soon.
        </p>
        <app-export-menu kind="fleet" />
      </section>

      <section class="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
        <h2 class="font-semibold">Vehicle report</h2>
        <p class="mb-4 mt-1 text-sm text-neutral-500">Every service, fuel fill and document for one vehicle.</p>
        <select
          class="mb-3 h-9 w-full max-w-xs rounded-lg border border-neutral-300 bg-white px-2.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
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
