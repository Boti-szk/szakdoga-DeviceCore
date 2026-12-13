import { Injectable, inject } from '@angular/core';
import { Firestore, collection, doc, getDocsFromServer, query, where, serverTimestamp, setDoc, updateDoc, Timestamp } from '@angular/fire/firestore';
import { createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import { getApps, initializeApp } from 'firebase/app';

import { TechnicianOption, CreateTechnician } from '../models/technician.model';
import { UserProfile } from '../models/user-profile.model';
import { AuthService } from './auth.service';

@Injectable({
    providedIn: 'root',
})
export class TechnicianService {
    private firestore = inject(Firestore);
    private authService = inject(AuthService);

    //másodlagos firebase konfiguráció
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
        const technicians = await getDocsFromServer(technicianQuery);

        return technicians.docs
            .map((userDocument) => {
                const userData = userDocument.data();

                return {
                    id: userDocument.id,
                    name: userData['name'] ?? '',
                    email: userData['email'] ?? '',
                    role: 'technician',
                    active: userData['active'] === true ? true : false,
                    createdAt: this.convertToDate(userData['createdAt']),
                    updatedAt: this.convertToDate(userData['updatedAt']),
                } as UserProfile;
            })
            .sort((firstTechnician, secondTechnician) => firstTechnician.name.localeCompare(secondTechnician.name, 'hu'));
    }

    //aktív szerelők lekérése
    async getActiveTechnicianOptions(): Promise<TechnicianOption[]> {
        const usersCollectionReference = collection(this.firestore, 'users');
        const technicianQuery = query(usersCollectionReference, where('role', '==', 'technician'), where('active', '==', true));
        const technicians = await getDocsFromServer(technicianQuery);

        return technicians.docs
            .map((userDocument) => {
                const userData = userDocument.data();

                return {
                    id: userDocument.id,
                    name: userData['name'] ?? 'Névtelen szerelő',
                };
            })
            .sort((firstTechnician, secondTechnician) => firstTechnician.name.localeCompare(secondTechnician.name, 'hu'));
    }

    //új szerelői fiók létrehozása
    async createTechnician(input: CreateTechnician): Promise<void> {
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
            const newTechnician = await createUserWithEmailAndPassword(
                secondaryAuth,
                input.email.trim(),
                input.password,
            );
            const newTechnicianId = newTechnician.user.uid;

            await setDoc(doc(this.firestore, 'users', newTechnicianId), {
                name: input.name.trim(),
                email: input.email.trim(),
                role: 'technician',
                active: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });

            await signOut(secondaryAuth);

        } catch (error) {
            await signOut(secondaryAuth).catch(() => {});
            console.error('Szerelő létrehozási hiba:', error);
            throw error;
        }
    }

    //szerelő aktiválása
    async activateTechnician(technicianId: string): Promise<void> {
        await this.updateTechnicianActiveState(technicianId, true);
    }

    //szerelő inaktiválása
    async inactivateTechnician(technicianId: string): Promise<void> {
        await this.updateTechnicianActiveState(technicianId, false);
    }

    //szerelő aktív állapotának módosítása
    private async updateTechnicianActiveState(technicianId: string, status: boolean): Promise<void> {
        this.checkAdminPermission();

        const userDocumentReference = doc(this.firestore, 'users', technicianId);

        await updateDoc(userDocumentReference, {
            active: status,
            updatedAt: serverTimestamp(),
        });
    }

    //másodlagos Firebase app lekérése vagy létrehozása
    private getSecondaryAuth() {
        const secondaryAppName = 'DeviceCoreSecondaryApp';
        const existingSecondaryApp = getApps().find((app) => app.name === secondaryAppName);
        const secondaryApp = existingSecondaryApp ? existingSecondaryApp : initializeApp(this.secondaryFirebaseConfig, secondaryAppName);

        return getAuth(secondaryApp);
    }

    //jogosultság ellenőrzése
    private checkAdminPermission(): void {
        if (!navigator.onLine) {
            throw new Error('A művelethez internetkapcsolat szükséges.');
        }

        const currentUserProfile = this.authService.getCurrentUserProfile();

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

    //dátummá alakítás
    private convertToDate(value: unknown): Date | null {
        if (!value) {
            return null;
        }

        if (value instanceof Date) {
            return value;
        }

        if (value instanceof Timestamp) {
            return value.toDate();
        }

        return null;
    }
}
