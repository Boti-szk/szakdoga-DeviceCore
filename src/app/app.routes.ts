import { Routes } from '@angular/router';

import { PublicLayout } from './layouts/public-layout/public-layout';
import { Login } from './pages/login/login';
import { CustomerSearch } from './pages/customer-search/customer-search';

import { authChildGuard, authGuard } from './guards/auth.guard';
import { adminGuard } from './guards/admin.guard';
import { technicianGuard } from './guards/technician.guard';

export const routes: Routes = [
    //külső publikus oldalak bejelentkezés nélkül
    {
        path: '',
        component: PublicLayout,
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
        loadComponent: () =>
            import('./pages/customer-ticket-detail/customer-ticket-detail').then((component) => component.CustomerTicketDetail),
    },

    //belső szervizoldali felületek bejelentkezés után
    {
        path: 'app',
        loadComponent: () =>
            import('./layouts/main-layout/main-layout').then((component) => component.MainLayout),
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
                loadComponent: () =>
                    import('./pages/dashboard/dashboard').then((component) => component.Dashboard),
            },
            {
                path: 'tickets/new-ticket',
                loadComponent: () =>
                    import('./pages/ticket-create/ticket-create').then((component) => component.TicketCreate),
                canActivate: [technicianGuard],
            },
            {
                path: 'tickets/:ticketId',
                loadComponent: () =>
                    import('./pages/ticket-detail/ticket-detail').then((component) => component.TicketDetail),
            },
            {
                path: 'technicians',
                loadComponent: () =>
                    import('./pages/technicians/technicians').then((component) => component.Technicians),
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
