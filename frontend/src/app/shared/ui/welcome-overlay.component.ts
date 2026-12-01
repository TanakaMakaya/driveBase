import { Component, input } from '@angular/core';
import { LoaderComponent } from './loader.component';

/** Resolves after a short beat so the welcome screen is seen (shorter if the person prefers less motion). */
export function welcomePause() {
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return new Promise<void>((resolve) => setTimeout(resolve, still ? 250 : 1100));
}

/** Full-screen "welcome" shown between signing in and the dashboard. */
@Component({
  selector: 'app-welcome-overlay',
  imports: [LoaderComponent],
  template: `
    <div class="fade-in fixed inset-0 z-[60] grid place-items-center bg-bg px-6" aria-live="polite">
      <div class="flex flex-col items-center text-center">
        <div class="pop-in"><app-loader [size]="132" [label]="title()" /></div>
        <h2 class="slide-up mt-6 font-display text-4xl" style="animation-delay:.15s">{{ title() }}</h2>
        @if (subtitle()) {
          <p class="slide-up mt-2 text-muted" style="animation-delay:.25s">{{ subtitle() }}</p>
        }
      </div>
    </div>
  `,
})
export class WelcomeOverlayComponent {
  title = input.required<string>();
  subtitle = input('');
}
