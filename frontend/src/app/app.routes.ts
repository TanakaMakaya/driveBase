import { Routes } from '@angular/router';
import { ShellComponent } from './layout/shell.component';

const page = () => import('./features/placeholder.page').then((m) => m.PlaceholderPage);

export const routes: Routes = [
  {
    path: '',
    component: ShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: page, data: { title: 'Fleet overview', section: 'Dashboard' } },
      { path: 'vehicles', loadComponent: page, data: { title: 'Vehicles', section: 'Fleet' } },
      { path: 'team', loadComponent: page, data: { title: 'Team', section: 'Fleet' } },
      { path: 'fuel', loadComponent: page, data: { title: 'Fuel log', section: 'Costs' } },
      { path: 'services', loadComponent: page, data: { title: 'Services', section: 'Costs' } },
      { path: 'documents', loadComponent: page, data: { title: 'Document vault', section: 'Compliance' } },
      { path: 'reports', loadComponent: page, data: { title: 'Reports', section: 'Insight' } },
      { path: 'settings', loadComponent: page, data: { title: 'Settings', section: 'Account' } },
    ],
  },
  { path: '**', redirectTo: '' },
];