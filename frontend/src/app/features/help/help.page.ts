import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../core/config';

interface Step { key: string; label: string; hint: string; link: string; done: boolean; }

const FAQ: { q: string; a: string }[] = [
  { q: 'How do I add a vehicle?', a: 'Go to Vehicles and choose Add vehicle. Enter the registration number, and optionally a name, make, model and year. Your plan sets how many vehicles you can add.' },
  { q: 'How do I log a service or a fuel fill?', a: 'Services and Fuel log each have a button at the top right. On a vehicle page you can also log a service for that truck. Include the odometer reading, because it keeps the vehicle\'s kilometres up to date and powers the L/100 km figure.' },
  { q: 'How do I edit or delete something?', a: 'Use the pencil to edit and the bin to delete, on vehicles, services, fuel fills, documents and drivers. Deleted items drop out of totals, reports and alerts straight away. Only owners and managers can delete. Deleting a vehicle also removes its services, fuel fills and documents from the app and reports.' },
  { q: 'How do document reminders work?', a: 'Add a licence disc, insurance, roadworthy or operating licence with its expiry date. DriveBase shows what is due soon or overdue on the dashboard and the bell, and emails owners and managers a daily digest at 30, 14, 7 and 1 day before, on the day, and weekly while overdue. You can switch the emails off in Settings.' },
  { q: 'Can I track other documents, like a fire extinguisher certificate?', a: 'Yes. When you add a document, choose Other and give it your own name, for example Fire extinguisher, Tracker subscription or Cross-border permit. You can add as many as you need, and they get the same alerts and reminders.' },
  { q: 'How do I view or renew a document?', a: 'Open the Document vault and click a document\'s name or View scan. A side panel shows the details and the photo or PDF, with Download and Open in new tab. Choose Renew to enter the new expiry date or attach a fresh scan. The reminders restart for the new date.' },
  { q: 'How is fuel efficiency (L/100 km) worked out?', a: 'From fuel fills that include the odometer reading. The first fill only marks the starting point. After that, the litres filled divided by the distance driven, times 100. Always enter the odometer for a reliable figure.' },
  { q: 'How do I get a report for my accountant or the boss?', a: 'Open Reports, choose the fleet or a single vehicle, pick the year and choose PDF or Excel. Excel reports have live totals your accountant can work with. Reports use your company currency. Exports are on the Fleet plan and above.' },
  { q: 'Can drivers log in?', a: 'Not yet. Managers record fuel fills and services in the dashboard. Drivers are kept as a simple list with a name and phone number, and you can assign each one to a truck.' },
  { q: 'Does it work without internet?', a: 'You can open pages you have already visited and read your data offline. Saving, editing and deleting need a connection for now.' },
  { q: 'Can I use it on my phone?', a: 'Yes. On a phone or tablet, tap the menu button at the top left to open the navigation. You can also add DriveBase to your home screen from your browser.' },
  { q: 'How do I change the currency or company name?', a: 'Settings. Switching currency changes how amounts are shown and printed everywhere, including reports. It does not convert existing amounts.' },
  { q: 'What happens when my trial ends?', a: 'You keep full access to read and download your data. Adding new records pauses until a plan is chosen.' },
];

const NEWS: { when: string; title: string; text: string }[] = [
  { when: 'November 2026', title: 'Your own document types', text: 'Add any document with its own name and expiry date, such as a fire extinguisher certificate or a permit, next to licence disc, insurance and roadworthy.' },
  { when: 'November 2026', title: 'Document preview panel', text: 'Open any document from the vault or a vehicle page to see its details and scan side by side, without leaving the page.' },
  { when: 'November 2026', title: 'Services page and Document vault', text: 'See every service and every document across the fleet, with filters, totals and status counts. Log, edit and renew from the same page.' },
  { when: 'November 2026', title: 'Edit and delete everywhere', text: 'Pencil and bin icons on vehicles, services, fuel fills, documents and drivers, each with a clear confirmation.' },
  { when: 'November 2026', title: 'Works on your phone', text: 'A menu button on small screens opens the full navigation.' },
  { when: 'November 2026', title: 'Welcome in the bell', text: 'New accounts get a Welcome notice in the notification bell that points to this guide, and it clears once the first vehicle is added.' },
  { when: 'November 2026', title: 'PDF and Excel reports', text: 'Download running costs and document status for the whole fleet or one vehicle, by year, in your company currency.' },
  { when: 'November 2026', title: 'Settings and currency', text: 'Company name, Rand or US dollar across the whole app, and a switch for reminder emails.' },
  { when: 'November 2026', title: 'Fuel log and drivers', text: 'Record fills with odometer and receipt, and see L/100 km and running cost per vehicle on the dashboard.' },
  { when: 'November 2026', title: 'Document reminders', text: 'Licence disc, insurance and roadworthy with expiry dates, a notification bell and daily email reminders.' },
];

@Component({
  selector: 'app-help-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="max-w-3xl space-y-8">
      <div>
        <div class="text-[13px] font-medium tracking-[.2em] text-muted">SUPPORT</div>
        <h1 class="mt-2.5 font-display text-5xl leading-none lg:text-7xl">Help &amp; feedback</h1>
        <p class="mt-3.5 max-w-xl text-lg text-muted">A quick guide, what is new, and a way to tell us what to improve.</p>
      </div>

      @if (steps().length) {
        <section class="rounded-3xl border border-line bg-card p-7">
          <div class="flex items-baseline justify-between">
            <h2 class="text-[13px] font-semibold uppercase tracking-[.16em]">Getting started</h2>
            <span class="text-sm text-muted">{{ doneCount() }} of {{ steps().length }} done</span>
          </div>
          <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
            <div class="h-full rounded-full" style="background:#2E7D5B" [style.width.%]="(doneCount() / steps().length) * 100"></div>
          </div>
          <ul class="mt-4 space-y-2">
            @for (s of steps(); track s.key) {
              <li>
                <a [routerLink]="s.link" class="flex items-start gap-3 rounded-lg p-2 hover:bg-line/40">
                  <span class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs"
                    [style.background]="s.done ? '#2E7D5B' : ''" [style.borderColor]="s.done ? '#2E7D5B' : '#a3a3a3'"
                    [style.color]="s.done ? '#fff' : 'transparent'">✓</span>
                  <span class="text-sm">
                    <span class="font-medium" [class.line-through]="s.done" [class.text-muted]="s.done">{{ s.label }}</span><br />
                    <span class="text-muted">{{ s.hint }}</span>
                  </span>
                </a>
              </li>
            }
          </ul>
        </section>
      }

      <section>
        <h2 class="mb-3 text-[13px] font-semibold uppercase tracking-[.16em]">How it works</h2>
        <div class="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
          @for (f of faq; track f.q) {
            <details class="group px-7 py-5">
              <summary class="cursor-pointer list-none text-sm font-medium">{{ f.q }}</summary>
              <p class="mt-2 text-sm text-muted">{{ f.a }}</p>
            </details>
          }
        </div>
      </section>

      <section>
        <h2 class="mb-3 text-[13px] font-semibold uppercase tracking-[.16em]">What's new</h2>
        <ul class="space-y-3">
          @for (n of news; track n.title) {
            <li class="rounded-2xl border border-line bg-card p-5">
              <div class="text-xs text-muted">{{ n.when }}</div>
              <div class="mt-0.5 text-sm font-medium">{{ n.title }}</div>
              <p class="mt-1 text-sm text-muted">{{ n.text }}</p>
            </li>
          }
        </ul>
      </section>

      <section class="rounded-3xl border border-line bg-card p-7">
        <h2 class="text-[13px] font-semibold uppercase tracking-[.16em]">Send feedback</h2>
        <p class="mt-1 text-sm text-muted">Found a problem or have an idea? It goes straight to the person building DriveBase.</p>
        <form [formGroup]="form" (ngSubmit)="send()" class="mt-4 space-y-3">
          <select formControlName="category" aria-label="Type"
            class="h-10 w-full max-w-xs rounded-lg border border-line bg-bg px-3 text-sm text-text">
            <option value="idea">An idea</option>
            <option value="bug">Something is not working</option>
            <option value="other">Something else</option>
          </select>
          <textarea formControlName="message" rows="4" maxlength="3000" placeholder="Tell us what happened or what you would like to see"
            class="w-full rounded-lg border border-line bg-bg p-3 text-sm text-text"></textarea>
          @if (error()) { <p class="text-sm text-over-fg" role="alert">{{ error() }}</p> }
          @if (sent()) { <p class="text-sm" style="color:#2E7D5B" role="status">Thank you. We got your message.</p> }
          <button type="submit" [disabled]="busy()" class="h-10 rounded-lg px-5 text-sm font-semibold text-white disabled:opacity-60" style="background:#2E7D5B">
            {{ busy() ? 'Sending…' : 'Send feedback' }}
          </button>
        </form>
      </section>
    </div>
  `,
})
export class HelpPage implements OnInit {
  private http = inject(HttpClient);
  private fb = inject(FormBuilder);

  faq = FAQ;
  news = NEWS;
  steps = signal<Step[]>([]);
  busy = signal(false);
  sent = signal(false);
  error = signal('');

  form = this.fb.nonNullable.group({
    category: ['idea'],
    message: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(3000)]],
  });

  doneCount = () => this.steps().filter((s) => s.done).length;

  async ngOnInit() {
    const defs: Omit<Step, 'done'>[] = [
      { key: 'vehicles', label: 'Add your first vehicle', hint: 'Start with one truck or car.', link: '/vehicles' },
      { key: 'drivers', label: 'Add a driver', hint: 'Name and phone number is enough.', link: '/drivers' },
      { key: 'service-records', label: 'Record a service', hint: 'Log parts and labour for a vehicle.', link: '/services' },
      { key: 'documents', label: 'Add a document with an expiry date', hint: 'Licence disc, insurance or roadworthy.', link: '/documents' },
      { key: 'fuel-logs', label: 'Log a fuel fill', hint: 'Include the odometer to see L/100 km.', link: '/fuel' },
    ];
    try {
      const counts = await Promise.all(
        defs.map((d) => firstValueFrom(this.http.get<{ count: number }>(`${API_URL}/${d.key}/`))),
      );
      this.steps.set(defs.map((d, i) => ({ ...d, done: counts[i].count > 0 })));
    } catch {
      /* offline: hide the checklist, the rest of the page still works */
    }
  }

  async send() {
    this.form.markAllAsTouched();
    if (this.form.invalid) { this.error.set('Please write a little more.'); return; }
    this.busy.set(true);
    this.error.set('');
    this.sent.set(false);
    try {
      await firstValueFrom(this.http.post(`${API_URL}/feedback/`, { ...this.form.getRawValue(), page: location.pathname }));
      this.sent.set(true);
      this.form.patchValue({ message: '' });
      this.form.markAsUntouched();
    } catch {
      this.error.set('Could not send. Check your connection and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}