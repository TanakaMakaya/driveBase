import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';
import { ShellComponent } from './layout/shell.component';

const page = () => import('./features/placeholder.page').then((m) => m.PlaceholderPage);

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register.page').then((m) => m.RegisterPage),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage) },
      { path: 'vehicles', loadComponent: () => import('./features/vehicles/vehicles.page').then((m) => m.VehiclesPage) },
            { path: 'vehicles/:id', loadComponent: () => import('./features/vehicles/vehicle-detail.page').then((m) => m.VehicleDetailPage) },
      { path: 'team', loadComponent: page, data: { title: 'Team', section: 'Fleet' } },
      { path: 'drivers', loadComponent: () => import('./features/drivers/drivers.page').then((m) => m.DriversPage) },
      { path: 'fuel', loadComponent: () => import('./features/fuel/fuel.page').then((m) => m.FuelPage) },
      { path: 'services', loadComponent: page, data: { title: 'Services', section: 'Costs' } },
      { path: 'documents', loadComponent: page, data: { title: 'Document vault', section: 'Compliance' } },
      { path: 'reports', loadComponent: page, data: { title: 'Reports', section: 'Insight' } },
      { path: 'settings', loadComponent: page, data: { title: 'Settings', section: 'Account' } },
    ],
  },
  { path: '**', redirectTo: '' },
];