import { HttpClient } from '@angular/common/http';
import { Component, computed, HostListener, inject, input, OnDestroy, OnInit, output, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { fmtDate } from '../../shared/format';
import { DocumentService, VehicleDoc } from '../vehicles/document.service';

/** Side panel that shows a document's details and its scan (photo or PDF) without leaving the page. */
@Component({
  selector: 'app-document-viewer',
  imports: [RouterLink],
  template: `
    <div class="fixed inset-0 z-50 bg-black/50" (click)="closed.emit()"></div>
    <aside role="dialog" [attr.aria-label]="doc().doc_type_label"
           class="fixed inset-y-0 right-0 z-50 flex w-[620px] max-w-full flex-col overflow-y-auto border-l border-line bg-card shadow-2xl">
      <div class="flex items-start justify-between gap-4 border-b border-line px-8 py-6">
        <div class="min-w-0">
          <div class="text-[13px] font-medium tracking-[.2em] text-muted">DOCUMENT</div>
          <h2 class="mt-1.5 font-display text-4xl leading-none">{{ doc().doc_type_label }}</h2>
          <a [routerLink]="['/vehicles', doc().vehicle]" (click)="closed.emit()" class="mt-2 inline-block font-mono text-muted hover:underline">{{ doc().vehicle_reg }}</a>
        </div>
        <button type="button" (click)="closed.emit()" aria-label="Close" class="text-2xl leading-none text-muted">×</button>
      </div>

      <div class="px-8 py-6">
        <div class="grid grid-cols-2 gap-x-6 gap-y-5">
          <div>
            <div class="text-xs font-medium tracking-[.14em] text-muted">STATUS</div>
            <div class="mt-1.5">
              @switch (doc().status) {
                @case ('overdue') { <span class="rounded-full bg-over-bg px-3.5 py-1.5 text-sm font-medium text-over-fg">● {{ -doc().days_left }}d overdue</span> }
                @case ('soon') { <span class="rounded-full bg-soon-bg px-3.5 py-1.5 text-sm font-medium text-soon-fg">● {{ doc().days_left }}d left</span> }
                @default { <span class="text-sm">Valid</span> }
              }
            </div>
          </div>
          <div>
            <div class="text-xs font-medium tracking-[.14em] text-muted">{{ doc().status === 'overdue' ? 'EXPIRED' : 'EXPIRES' }}</div>
            <div class="mt-1.5 text-lg">{{ fmtDate(doc().expiry_date) }}</div>
          </div>
          @if (doc().reference) {
            <div class="col-span-2">
              <div class="text-xs font-medium tracking-[.14em] text-muted">REFERENCE</div>
              <div class="mt-1.5 font-mono">{{ doc().reference }}</div>
            </div>
          }
        </div>

        <div class="mt-7 text-xs font-medium tracking-[.14em] text-muted">SCAN</div>
        <div class="mt-2.5">
          @if (!current().url) {
            <div class="rounded-2xl border border-dashed border-line px-6 py-12 text-center text-muted">
              No scan attached. Use Renew to add a photo or PDF.
            </div>
          } @else if (state() === 'loading') {
            <div class="rounded-2xl border border-line px-6 py-12 text-center text-muted">Loading preview…</div>
          } @else if (state() === 'error') {
            <div class="rounded-2xl border border-line px-6 py-10 text-center">
              <p class="text-muted">Could not load the preview. The link may have expired.</p>
              <button type="button" (click)="retry()" class="mt-4 rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-line/40">Try again</button>
            </div>
          } @else if (isPdf()) {
            <iframe [src]="safeUrl()" title="Document scan" class="h-[62vh] w-full rounded-2xl border border-line bg-bg"></iframe>
          } @else {
            <img [src]="blobUrl()" alt="Document scan" class="max-h-[62vh] w-full rounded-2xl border border-line bg-bg object-contain" />
          }
        </div>
      </div>

      <div class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line px-8 py-5">
        <div class="flex gap-4 text-sm font-medium text-moss">
          @if (blobUrl()) {
            <a [href]="blobUrl()" [download]="filename()" class="hover:underline">Download</a>
            <a [href]="blobUrl()" target="_blank" rel="noopener" class="hover:underline">Open in new tab ↗</a>
          }
        </div>
        <button type="button" (click)="renew.emit(doc())" class="rounded-[14px] bg-moss px-5 py-2.5 text-sm font-medium text-white">Renew</button>
      </div>
    </aside>
  `,
})
export class DocumentViewerComponent implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private sanitizer = inject(DomSanitizer);
  private docs = inject(DocumentService);

  doc = input.required<VehicleDoc>();
  closed = output<void>();
  renew = output<VehicleDoc>();

  fmtDate = fmtDate;
  state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  blobUrl = signal('');
  isPdf = signal(false);
  safeUrl = computed<SafeResourceUrl>(() => this.sanitizer.bypassSecurityTrustResourceUrl(this.blobUrl()));

  /** The freshest copy of the document (its signed link is renewed whenever the list reloads). */
  current = computed(() => this.docs.all().find((d) => d.id === this.doc().id) ?? this.doc());
  filename = computed(() => {
    const d = this.doc();
    return `${d.vehicle_reg}-${d.doc_type}`.replace(/\s+/g, '-').toLowerCase() + (this.isPdf() ? '.pdf' : '.jpg');
  });

  ngOnInit() { this.load(); }
  ngOnDestroy() { this.release(); }

  @HostListener('document:keydown.escape')
  esc() { this.closed.emit(); }

  async retry() {
    await this.docs.loadAll().catch(() => {}); // fresh signed links
    this.load();
  }

  private async load() {
    const url = this.current().url;
    if (!url) { this.state.set('idle'); return; }
    this.state.set('loading');
    try {
      const blob = await firstValueFrom(this.http.get(url, { responseType: 'blob' }));
      const head = await blob.slice(0, 5).text();
      const pdf = blob.type === 'application/pdf' || head.startsWith('%PDF');
      this.release();
      this.isPdf.set(pdf);
      this.blobUrl.set(URL.createObjectURL(pdf && blob.type !== 'application/pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private release() {
    if (this.blobUrl()) URL.revokeObjectURL(this.blobUrl());
    this.blobUrl.set('');
  }
}
