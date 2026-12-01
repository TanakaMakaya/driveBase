import { Component } from '@angular/core';

@Component({
  selector: 'app-auth-layout',
  template: `
    <div class="grid min-h-screen lg:grid-cols-[1fr_520px]">
      <section class="hidden flex-col justify-between bg-sidebar p-14 text-[#a9a79f] lg:flex">
        <img src="brand/logo-compact-dark.png" alt="DriveBase" class="w-[220px]" />
        <div>
          <h2 class="font-display text-6xl leading-[1.05] text-cream">Every truck.<br />Every service.<br />One place.</h2>
          <p class="mt-6 max-w-md text-lg">Track costs, documents and drivers for your whole fleet. Works offline, syncs when you're back online.</p>
        </div>
        <div class="text-sm">Track · Maintain · Optimise</div>
      </section>
      <section class="flex items-center justify-center px-6 py-12">
        <div class="w-full max-w-[400px]">
          <img src="brand/logo-compact-light.png" alt="DriveBase" class="mb-10 w-[180px] dark:hidden lg:hidden" />
          <img src="brand/logo-compact-dark.png" alt="DriveBase" class="mb-10 hidden w-[180px] dark:block dark:lg:hidden" />
          <div class="auth-stagger"><ng-content /></div>
        </div>
      </section>
    </div>
  `,
})
export class AuthLayoutComponent {}