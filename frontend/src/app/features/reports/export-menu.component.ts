import { Component, computed, inject, input, signal } from '@angular/core';
import { ExportService, ExportKind } from './export.service';

/** Year + format picker with a Download button. Use kind="fleet" or kind="vehicle". */
@Component({
  selector: 'app-export-menu',
  standalone: true,
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <select
        class="h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
        aria-label="Period"
        [value]="year()"
        (change)="year.set($any($event.target).value)"
      >
        @for (y of years; track y) {
          <option [value]="y">{{ y === 'all' ? 'All time' : y }}</option>
        }
      </select>

      <div class="inline-flex overflow-hidden rounded-lg border border-neutral-300 dark:border-neutral-700" role="group" aria-label="Format">
        @for (f of formats; track f.value) {
          <button
            type="button"
            class="h-9 px-3 text-sm font-medium"
            [style.background]="type() === f.value ? '#2E7D5B' : ''"
            [style.color]="type() === f.value ? '#fff' : ''"
            (click)="type.set(f.value)"
          >{{ f.label }}</button>
        }
      </div>

      <button
        type="button"
        class="h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60"
        style="background:#2E7D5B"
        [disabled]="busy() || !canRun()"
        (click)="run()"
      >{{ busy() ? 'Preparing…' : 'Download' }}</button>
    </div>
    @if (error()) {
      <p class="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">{{ error() }}</p>
    }
  `,
})
export class ExportMenuComponent {
  private exports = inject(ExportService);

  kind = input<'fleet' | 'vehicle'>('fleet');
  vehicleId = input<string>('');
  reg = input<string>('');

  year = signal(String(new Date().getFullYear()));
  type = signal<ExportKind>('pdf');
  busy = signal(false);
  error = signal('');

  years = (() => {
    const y = new Date().getFullYear();
    return [String(y), String(y - 1), String(y - 2), 'all'];
  })();
  formats: { value: ExportKind; label: string }[] = [
    { value: 'pdf', label: 'PDF' },
    { value: 'xlsx', label: 'Excel' },
  ];

  canRun = computed(() => this.kind() === 'fleet' || !!this.vehicleId());

  async run() {
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.kind() === 'fleet') await this.exports.fleet(this.type(), this.year());
      else await this.exports.vehicle(this.vehicleId(), this.reg(), this.type(), this.year());
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
