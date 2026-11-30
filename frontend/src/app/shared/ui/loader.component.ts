import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ThemeService } from '../../core/theme.service';

/** The DriveBase mark with the road's centre line moving toward the horizon. */
const ROAD = 'M96 302 L104 291 L112 279 L120 269 L128 258 L136 249 L144 240 L152 231 L160 223 L168 215 L176 208 L184 201 L192 194 L200 188 L208 183 L216 177 L224 172 L232 168 L240 163 L248 160 L256 156 L264 153 L272 150 L280 147 L288 144 L296 142 L304 140 L312 138 L320 137 L328 135 L336 134 L344 133 L352 132 L360 132 L368 131 L376 131 L384 130';
const DASHES = 5;
const DURATION = 1.8; // seconds per trip along the road
let seq = 0;

@Component({
  selector: 'app-loader',
  host: { class: 'inline-flex' },
  template: `<span class="flex" role="status" [attr.aria-label]="label()" [innerHTML]="html()"></span>`,
})
export class LoaderComponent {
  private sanitizer = inject(DomSanitizer);
  private theme = inject(ThemeService);
  private id = `road-${++seq}`;
  private still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  size = input(96); // width in px
  label = input('Loading');

  html = computed(() => {
    const w = this.size();
    const h = Math.round((w * 378) / 528);
    const dark = this.theme.isDark();
    if (this.still) {
      // reduced motion: show the logo as it is, no movement
      const src = `brand/mark-${dark ? 'dark' : 'light'}.png`;
      return this.sanitizer.bypassSecurityTrustHtml(
        `<svg width="${w}" height="${h}" viewBox="0 0 528 378" aria-hidden="true"><image href="${src}" width="528" height="378"/></svg>`,
      );
    }
    const src = `brand/loader-mark-${dark ? 'dark' : 'light'}.png`;
    let dashes = '';
    for (let i = 0; i < DASHES; i++) {
      const begin = (-(DURATION * i) / DASHES).toFixed(2);
      dashes += `<g opacity="0">
        <animateMotion dur="${DURATION}s" begin="${begin}s" repeatCount="indefinite" rotate="auto" calcMode="linear"><mpath href="#${this.id}"/></animateMotion>
        <animate attributeName="opacity" dur="${DURATION}s" begin="${begin}s" repeatCount="indefinite" values="0;1;1;0" keyTimes="0;0.12;0.9;1"/>
        <rect x="-30" y="-12.5" width="60" height="25" rx="2" fill="#2E7D5B">
          <animateTransform attributeName="transform" type="scale" dur="${DURATION}s" begin="${begin}s" repeatCount="indefinite" values="1 1;0.36 0.1" keyTimes="0;1"/>
        </rect></g>`;
    }
    return this.sanitizer.bypassSecurityTrustHtml(
      `<svg width="${w}" height="${h}" viewBox="0 0 528 378" aria-hidden="true">
        <path id="${this.id}" d="${ROAD}" fill="none"/>
        <image href="${src}" width="528" height="378"/>${dashes}</svg>`,
    );
  });
}
