import { Routes } from '@angular/router';

import { Login } from './pages/login/login';
import { CustomerSearch } from './pages/customer-search/customer-search';

import { authChildGuard, authGuard } from './guards/auth.guard';
import { adminGuard } from './guards/admin.guard';
import { technicianGuard } from './guards/technician.guard';

export const routes: Routes = [
  {
    //külső publikus oldalak bejelentkezés nélkül
    path: '',
    loadComponent: () => import('./layouts/public-layout/public-layout').then(m => m.PublicLayout),
    children: [
      {
        path: '',
        redirectTo: 'customer-search',
        pathMatch: 'full',
      },
      {
        path: 'login',
        component: Login,
      },
      {
        path: 'customer-search',
        component: CustomerSearch,
    },
    ],
  },

  //ügyféloldali munkalapnézet bejelentkezés nélkül
  {
    path: 'customer-ticket/:ticketId',
    loadComponent: () => import('./pages/customer-ticket-detail/customer-ticket-detail').then(m => m.CustomerTicketDetail),
  },

  //belső szervizoldali felületek bejelentkezés után
  {
    path: 'app',
    loadComponent: () => import('./layouts/main-layout/main-layout').then(m => m.MainLayout),
    canActivate: [authGuard],
    canActivateChild: [authChildGuard],
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () => import('./pages/dashboard/dashboard').then(m => m.Dashboard),
      },
      {
        path: 'tickets/new',
        loadComponent: () => import('./pages/ticket-create/ticket-create').then(m => m.TicketCreate),
        canActivate: [technicianGuard],
      },
      {
        path: 'tickets/:ticketId',
        loadComponent: () => import('./pages/ticket-detail/ticket-detail').then(m => m.TicketDetail),
      },
      {
        path: 'technicians',
        loadComponent: () => import('./pages/technicians/technicians').then(m => m.Technicians),
        canActivate: [adminGuard],
      },
    ],
  },

  //nem létező útvonalak átirányítása a keresőoldalra
  {
    path: '**',
    redirectTo: 'customer-search',
    pathMatch: 'full',
  },
];