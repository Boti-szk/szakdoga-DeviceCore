import { inject } from '@angular/core';
import { CanActivateFn, CanActivateChildFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

//felhasználói profil ellenőrzése
export const authGuard: CanActivateFn = async () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    const userProfile = await authService.loadUserProfile();

    if (!userProfile) {
        return router.createUrlTree(['/login']);
    }

    return true;
};

export const authChildGuard: CanActivateChildFn = authGuard;
