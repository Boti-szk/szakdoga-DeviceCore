import { Injectable, inject } from '@angular/core';
import { Auth, User, authState, signInWithEmailAndPassword, signOut } from '@angular/fire/auth';
import { Firestore, Timestamp, doc, getDocFromServer } from '@angular/fire/firestore';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';

import { UserProfile } from '../models/user-profile.model';

@Injectable({
    providedIn: 'root',
})
export class AuthService {
    private auth = inject(Auth);
    private firestore = inject(Firestore);
    private router = inject(Router);
    private readonly offlineProfileKey = 'offlineProfile';

    //bejelentkezési állapot lekérése és felhasználói profil figyelése
    readonly currentUser$: Observable<User | null> = authState(this.auth);
    private currentUserProfileSubject = new BehaviorSubject<UserProfile | null>(null);
    readonly currentUserProfile$ = this.currentUserProfileSubject.asObservable();

    constructor() {
        this.watchAuthState();
    }

    //bejelentkezési állapot figyelése
    private watchAuthState(): void {
        this.currentUser$.subscribe((user) => {
            const userProfile = this.currentUserProfileSubject.value;

            if (!user || (userProfile && userProfile.id !== user.uid)) {
                this.setCurrentUserProfile(null);
            }
        });
    }

    //bejelentkezés (email-jelszó)
    async login(email: string, password: string): Promise<UserProfile> {
        if (!navigator.onLine) {
            throw new Error('A bejelentkezéshez internetkapcsolat szükséges.');
        }

        const userCredential = await signInWithEmailAndPassword(
            this.auth,
            email,
            password,
        );

        try {
            return await this.loadVerifiedProfile(userCredential.user.uid);
        } catch (error) {
            if (this.getCurrentUserId() === userCredential.user.uid) {
                await this.logoutWithoutNavigation();
            }

            throw error;
        }
    }

    //kijelentkezés és átirányítás
    async logout(): Promise<void> {
        await this.logoutWithoutNavigation();
        await this.router.navigate(['/login']);
    }

    //kijelentkezés átirányítás nélkül
    private async logoutWithoutNavigation(): Promise<void> {
        await signOut(this.auth);
        this.setCurrentUserProfile(null);
    }

    //felhasználói profil betöltése
    async loadUserProfile(): Promise<UserProfile | null> {
        const user = await firstValueFrom(this.currentUser$);

        if (!user) {
            this.setCurrentUserProfile(null);
            return null;
        }

        if (!navigator.onLine) {
            return this.getOfflineUserProfile(user.uid);
        }

        try {
            return await this.loadVerifiedProfile(user.uid);
        } catch (error) {
            console.error('Felhasználói profil betöltési hiba:', error);

            if (this.getCurrentUserId() !== user.uid) {
                return null;
            }

            if (!navigator.onLine) {
                return this.getOfflineUserProfile(user.uid);
            }

            await this.logoutWithoutNavigation();
            return null;
        }
    }

    //profil ellenőrzése
    private async loadVerifiedProfile(uid: string): Promise<UserProfile> {
        const userProfile = await this.getUserProfile(uid);

        if (!userProfile) {
            throw new Error('Ehhez a felhasználóhoz nem tartozik profil.');
        }

        if (!userProfile.active) {
            throw new Error('Ez a felhasználói fiók inaktív.');
        }

        if (this.getCurrentUserId() !== uid) {
            throw new Error('A munkamenet megváltozott, próbálja újra.');
        }

        this.setCurrentUserProfile(userProfile);

        return userProfile;
    }

    //felhasználói profil lekérése firestore-ból
    async getUserProfile(uid: string): Promise<UserProfile | null> {
        const userDocumentReference = doc(this.firestore, 'users', uid);
        const userDocument = await getDocFromServer(userDocumentReference);

        if (!userDocument.exists()) {
            return null;
        }

        const userdata = userDocument.data();

        if (userdata['role'] !== 'admin' && userdata ['role'] !== 'technician') {
            return null;
        }

        return {
            id: userDocument.id,
            name: userdata['name'] ?? '',
            email: userdata['email'] ?? '',
            role: userdata['role'],
            active: userdata['active'] === true,
            createdAt: this.convertToDate(userdata['createdAt']),
            updatedAt: this.convertToDate(userdata['updatedAt']),
        };
    }

    //felhasználói profil lekérése helyi tárolóból
    private getOfflineUserProfile(uid: string): UserProfile | null {
        if (this.getCurrentUserId() !== uid) {
            return null;
        }

        try {
            const savedProfile = localStorage.getItem(this.offlineProfileKey);

            if (!savedProfile) {
                return null;
            }

            const userProfile = JSON.parse(savedProfile) as UserProfile;

            if (userProfile.id !== uid || userProfile.role !== 'technician' || userProfile.active !== true) {
                return null;
            }

            userProfile.createdAt = this.convertToDate(userProfile.createdAt);
            userProfile.updatedAt = this.convertToDate(userProfile.updatedAt);

            this.setCurrentUserProfile(userProfile);

            return userProfile;

        } catch (error) {
            console.error('Helyi profil betöltési hiba:', error);
            return null;
        }
    }

    //aktuális felhasználói profil eltárolása
    private setCurrentUserProfile(userProfile: UserProfile | null): void {
        this.currentUserProfileSubject.next(userProfile);

        try {
            if (userProfile?.role === 'technician' && userProfile.active) {
                localStorage.setItem(this.offlineProfileKey,JSON.stringify(userProfile));
            } else {
                localStorage.removeItem(this.offlineProfileKey);
            }
        } catch (error) {
            console.error('Helyi profil mentési hiba:', error);
        }
    }

    getCurrentUserId(): string | null {
        return this.auth.currentUser?.uid ?? null;
    }

    getCurrentUserProfile(): UserProfile | null {
        const userProfile = this.currentUserProfileSubject.value;

        if (userProfile?.id !== this.getCurrentUserId()) {
            return null;
        }

        return userProfile;
    }

    isLoggedIn(): boolean {
        return this.auth.currentUser !== null;
    }

    isActiveUser(): boolean {
        return this.getCurrentUserProfile()?.active === true;
    }

    isAdmin(): boolean {
        return this.getCurrentUserProfile()?.role === 'admin';
    }

    isTechnician(): boolean {
        return this.getCurrentUserProfile()?.role === 'technician';
    }

    //dátummá alakítás
    private convertToDate(value: unknown): Date | null {
        if (!value) {
            return null;
        }

        if (value instanceof Date) {
            return value;
        }

        if (typeof value === 'string') {
            const date = new Date(value);
            if (!isNaN(date.getTime())) {
                return date;
            }
        }

        if (value instanceof Timestamp) {
            return value.toDate();
        }

        return null;
    }
}
