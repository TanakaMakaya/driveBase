import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-placeholder',
  template: `
    <div class="text-[13px] font-medium tracking-[.2em] text-muted">{{ section.toUpperCase() }}</div>
    <h1 class="mt-2.5 font-display text-5xl lg:text-7xl leading-none">{{ title }}</h1>
    <p class="mt-3.5 text-lg text-muted">This page is coming next.</p>
  `,
})
export class PlaceholderPage {
  private route = inject(ActivatedRoute);
  title = this.route.snapshot.data['title'] ?? '';
  section = this.route.snapshot.data['section'] ?? '';
}