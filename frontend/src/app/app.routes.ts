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
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    // no guestGuard: the link must work even if someone is signed in on this browser
    path: 'reset-password',
    loadComponent: () => import('./features/auth/reset-password.page').then((m) => m.ResetPasswordPage),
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
      { path: 'trips', loadComponent: () => import('./features/trips/trips.page').then((m) => m.TripsPage) },
      { path: 'fuel', loadComponent: () => import('./features/fuel/fuel.page').then((m) => m.FuelPage) },
      { path: 'services', loadComponent: () => import('./features/services/services.page').then((m) => m.ServicesPage) },
      { path: 'documents', loadComponent: () => import('./features/documents/documents.page').then((m) => m.DocumentsPage) },
      { path: 'reports', loadComponent: () => import('./features/reports/reports.page').then(m => m.ReportsPage) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings.page').then(m => m.SettingsPage) },
      { path: 'help', loadComponent: () => import('./features/help/help.page').then(m => m.HelpPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];