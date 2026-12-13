import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

//szerelő jogosultság ellenőrzése
export const technicianGuard: CanActivateFn = async () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    const userProfile = await authService.loadUserProfile();

    if (!userProfile) {
        return router.createUrlTree(['/login']);
    }

    if (userProfile.role !== 'technician') {
        return router.createUrlTree(['/app/dashboard']);
    }

    return true;
};
