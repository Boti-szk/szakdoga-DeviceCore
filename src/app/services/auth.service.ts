import { Injectable, inject } from '@angular/core';
import { Auth, User, UserCredential, authState, signInWithEmailAndPassword, signOut } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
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

    readonly currentUser$: Observable<User | null> = authState(this.auth);

    private currentUserProfileSubject = new BehaviorSubject<UserProfile | null>(null);
    readonly currentUserProfile$ = this.currentUserProfileSubject.asObservable();

    constructor() {
        this.watchAuthState();
    }

    //bejelentkezési állapot figyelése
    private watchAuthState(): void {
        this.currentUser$.subscribe(async user => {
            if (!user) {
                this.currentUserProfileSubject.next(null);
                return;
            }

            const userProfile = await this.getUserProfile(user.uid);

            if (!userProfile) {
                await this.logoutWithoutNavigation();
                alert('Ehhez a felhasználóhoz nem tartozik profil.');
                return;
            }

            if (!userProfile.active) {
                await this.logoutWithoutNavigation();
                alert('Ez a felhasználói fiók inaktív.');
                return;
            }

            this.currentUserProfileSubject.next(userProfile);
        });
    }

    //bejelentkezés email és jelszó alapján
    async login(email: string, password: string): Promise<UserProfile> {
        try {
            const userCredential: UserCredential = await signInWithEmailAndPassword(this.auth, email, password);
            const userProfile = await this.getUserProfile(userCredential.user.uid);

            if (!userProfile) {
                await this.logoutWithoutNavigation();
                throw new Error('Ehhez a felhasználóhoz nem tartozik profil.');
            }

            if (!userProfile.active) {
                await this.logoutWithoutNavigation();
                throw new Error('Ez a felhasználói fiók inaktív.');
            }

            this.currentUserProfileSubject.next(userProfile);

            return userProfile;
        }
        catch (error) {
            console.error('Bejelentkezési hiba:', error);
            throw error;
        }
    }

    //kijelentkezés és átirányítás
    async logout(): Promise<void> {
        await signOut(this.auth);
        this.currentUserProfileSubject.next(null);
        this.router.navigate(['/login']);
    }

    //kijelentkezés átirányítás nélkül
    private async logoutWithoutNavigation(): Promise<void> {
        await signOut(this.auth);
        this.currentUserProfileSubject.next(null);
    }

    //aktuális felhasználói profil újratöltése
    async loadCurrentUserProfile(): Promise<UserProfile | null> {
        const user = await firstValueFrom(this.currentUser$);

        if (!user) {
            this.currentUserProfileSubject.next(null);
            return null;
        }

        const userProfile = await this.getUserProfile(user.uid);

        if (!userProfile) {
            await this.logoutWithoutNavigation();
            return null;
        }

        if (!userProfile.active) {
            await this.logoutWithoutNavigation();
            return null;
        }

        this.currentUserProfileSubject.next(userProfile);

        return userProfile;
    }

    //felhasználói profil lekérése
    async getUserProfile(uid: string): Promise<UserProfile | null> {
        try {
            const userDocumentReference = doc(this.firestore, 'users', uid);
            const userDocumentSnapshot = await getDoc(userDocumentReference);

            if (!userDocumentSnapshot.exists()) {
                return null;
            }

            const data = userDocumentSnapshot.data();

            return {
                id: userDocumentSnapshot.id,
                name: data['name'] ?? '',
                email: data['email'] ?? '',
                role: data['role'] ?? 'technician',
                active: data['active'] ?? false,
                createdAt: this.convertToDate(data['createdAt']),
                updatedAt: this.convertToDate(data['updatedAt']),
            };
        }
        catch (error) {
            console.error('Felhasználói profil lekérési hiba:', error);
            throw error;
        }
    }

    getCurrentUserId(): string | null {
        return this.auth.currentUser?.uid ?? null;
    }

    getCurrentUserProfileSnapshot(): UserProfile | null {
        return this.currentUserProfileSubject.value;
    }

    isLoggedIn(): boolean {
        return !!this.auth.currentUser;
    }

    isAdmin(): boolean {
        return this.currentUserProfileSubject.value?.role === 'admin';
    }

    isTechnician(): boolean {
        return this.currentUserProfileSubject.value?.role === 'technician';
    }

    isActiveUser(): boolean {
        return this.currentUserProfileSubject.value?.active === true;
    }

    //dátum formázása
    private convertToDate(value: unknown): Date | null {
        if (!value) {
            return null;
        }

        if (value instanceof Date) {
            return value;
        }

        if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
            return (value as { toDate: () => Date }).toDate();
        }

        return null;
    }
}