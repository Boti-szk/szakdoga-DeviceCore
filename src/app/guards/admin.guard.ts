import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

//admin jogosultság ellenőrzése
export const adminGuard: CanActivateFn = async () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    const userProfile = await authService.loadUserProfile();

    if (!userProfile) {
        return router.createUrlTree(['/login']);
    }

    if (userProfile.role !== 'admin') {
        return router.createUrlTree(['/app/dashboard']);
    }

    return true;
};
