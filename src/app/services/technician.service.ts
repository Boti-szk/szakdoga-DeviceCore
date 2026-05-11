import { Injectable, inject } from '@angular/core';
import { Firestore, collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from '@angular/fire/firestore';

import { createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import { getApps, initializeApp } from 'firebase/app';

import { TechnicianOption } from '../models/technician-option.model';
import { UserProfile } from '../models/user-profile.model';
import { AuthService } from './auth.service';

export interface CreateTechnicianInput {
    name: string;
    email: string;
    password: string;
}

@Injectable({
    providedIn: 'root',
})
export class TechnicianService {
    private firestore = inject(Firestore);
    private authService = inject(AuthService);

    private secondaryFirebaseConfig = {
        apiKey: 'AIzaSyAVDNK1KYghkM7h23VnAubZ-68Ce2K1mSA',
        authDomain: 'device-core.firebaseapp.com',
        projectId: 'device-core',
        storageBucket: 'device-core.firebasestorage.app',
        messagingSenderId: '252514427837',
        appId: '1:252514427837:web:edcbaec6fb9ed2338228d4',
    };

    //szerelők lekérése
    async getTechnicians(): Promise<UserProfile[]> {
        this.checkAdminPermission();

        const usersCollectionReference = collection(this.firestore, 'users');
        const technicianQuery = query(usersCollectionReference, where('role', '==', 'technician'));
        const snapshot = await getDocs(technicianQuery);

        return snapshot.docs
            .map(userDocument => {
                const data = userDocument.data();

                return {
                    id: userDocument.id,
                    name: data['name'] ?? '',
                    email: data['email'] ?? '',
                    role: data['role'] ?? 'technician',
                    active: data['active'] ?? false,
                    createdAt: this.convertToDate(data['createdAt']),
                    updatedAt: this.convertToDate(data['updatedAt']),
                } as UserProfile;
            })
            .sort((firstTechnician, secondTechnician) => firstTechnician.name.localeCompare(secondTechnician.name));
    }

    //aktív szerelők lekérése
    async getActiveTechnicianOptions(): Promise<TechnicianOption[]> {
        const usersCollectionReference = collection(this.firestore, 'users');
        const technicianQuery = query(usersCollectionReference, where('role', '==', 'technician'), where('active', '==', true));
        const snapshot = await getDocs(technicianQuery);

        return snapshot.docs
            .map(userDocument => {
                const data = userDocument.data();

                return {
                    id: userDocument.id,
                    name: data['name'] ?? 'Névtelen szerelő',
                };
            })
            .sort((firstTechnician, secondTechnician) => firstTechnician.name.localeCompare(secondTechnician.name));
    }

    //új szerelői fiók létrehozása
    async createTechnician(input: CreateTechnicianInput): Promise<void> {
        this.checkAdminPermission();

        if (!input.name.trim()) {
            throw new Error('A név megadása kötelező.');
        }

        if (!input.email.trim()) {
            throw new Error('Az email cím megadása kötelező.');
        }

        if (!input.password || input.password.length < 6) {
            throw new Error('A jelszó legalább 6 karakter legyen.');
        }

        const secondaryAuth = this.getSecondaryAuth();

        try {
            const userCredential = await createUserWithEmailAndPassword(secondaryAuth, input.email.trim(), input.password);
            const newUserId = userCredential.user.uid;

            await setDoc(doc(this.firestore, 'users', newUserId), {
                name: input.name.trim(),
                email: input.email.trim(),
                role: 'technician',
                active: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });

            await signOut(secondaryAuth);
        }
        catch (error) {
            await signOut(secondaryAuth).catch(() => {});
            console.error('Szerelő létrehozási hiba:', error);
            throw error;
        }
    }

    //szerelő aktiválása
    async activateTechnician(technicianId: string): Promise<void> {
        await this.setTechnicianActiveState(technicianId, true);
    }

    //szerelő inaktiválása
    async deactivateTechnician(technicianId: string): Promise<void> {
        await this.setTechnicianActiveState(technicianId, false);
    }

    //szerelő aktív állapotának módosítása
    private async setTechnicianActiveState(technicianId: string, active: boolean): Promise<void> {
        this.checkAdminPermission();

        const userDocumentReference = doc(this.firestore, 'users', technicianId);

        await updateDoc(userDocumentReference, {
            active,
            updatedAt: serverTimestamp(),
        });
    }

    //másodlagos Firebase app létrehozása
    private getSecondaryAuth() {
        const secondaryAppName = 'DeviceCoreSecondaryApp';
        const existingSecondaryApp = getApps().find(app => app.name === secondaryAppName);
        const secondaryApp = existingSecondaryApp ? existingSecondaryApp : initializeApp(this.secondaryFirebaseConfig, secondaryAppName);

        return getAuth(secondaryApp);
    }

    //jogosultság ellenőrzése
    private checkAdminPermission(): void {
        const currentUserProfile = this.authService.getCurrentUserProfileSnapshot();

        if (!currentUserProfile) {
            throw new Error('A művelethez bejelentkezés szükséges.');
        }

        if (!currentUserProfile.active) {
            throw new Error('Az aktuális felhasználói fiók inaktív.');
        }

        if (currentUserProfile.role !== 'admin') {
            throw new Error('A művelet csak adminisztrátor számára érhető el.');
        }
    }

    //dátum fomrázása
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
