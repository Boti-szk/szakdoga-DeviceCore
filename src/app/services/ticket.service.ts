import { Injectable, inject } from '@angular/core';
import {Firestore, collection, doc, getDocsFromServer, getDocFromServer, runTransaction,
        query, serverTimestamp, setDoc, updateDoc, where, Timestamp } from '@angular/fire/firestore';
import { FirebaseError } from '@firebase/app';

import { AuthService } from './auth.service';
import { NetworkService } from './network.service';
import { OfflineTicketService } from './offline-ticket.service';

import { CreateTicketInput, Ticket, UpdateTicketInput } from '../models/ticket.model';
import { isValidStatusTransition } from '../models/ticket-status.model';
import { UserProfile } from '../models/user-profile.model';
import { OfflineTicket, SyncResult } from '../models/offline-ticket.model';

@Injectable({
    providedIn: 'root',
})
export class TicketService {
    private firestore = inject(Firestore);
    private authService = inject(AuthService);
    private networkService = inject(NetworkService);
    private offlineTicketService = inject(OfflineTicketService);

    private syncPromise : Promise<SyncResult> | null = null;
    private syncingUserId: string | null = null;

    //új munkalap létrehozása
    async createTicket(input: CreateTicketInput): Promise<Ticket> {
        const currentUserId = this.authService.getCurrentUserId();

        if (!currentUserId) {
            throw new Error('A munkalap létrehozásához bejelentkezés szükséges.');
        }

        const currentUserProfile = this.authService.getCurrentUserProfile();

        if (!currentUserProfile || !currentUserProfile.active) {
            throw new Error('Nincs aktív bejelentkezett felhasználó.');
        }

        if (currentUserProfile.role !== 'technician') {
            throw new Error('Munkalapot csak szerelő hozhat létre.');
        }

        const ticketDocumentReference = doc(collection(this.firestore, 'tickets'));
        const ticketId = this.createTicketId();

        const createdTicket: Ticket = {
            id: ticketDocumentReference.id,
            ticketId,
            accessCode: ticketDocumentReference.id,
            status: 'received',
            assignedTo: currentUserId,
            archived: false,
            createdAt: new Date(),
            updatedAt: new Date(),
            customerName: input.customerName,
            customerPhone: input.customerPhone,
            customerEmail: input.customerEmail,
            deviceType: input.deviceType,
            deviceName: input.deviceName,
            brand: input.brand,
            model: input.model,
            serialNumber: input.serialNumber,
            accessories: input.accessories,
            problemDescription: input.problemDescription,
            note: input.note,
        };

        if (this.networkService.isOnline()) {
            await setDoc(ticketDocumentReference, {
                ...createdTicket,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });

            try {
                const ticketDocument = await getDocFromServer(ticketDocumentReference);

                if (ticketDocument.exists()) {
                    const serverTicket = this.convertTicketDocument(ticketDocument.id, ticketDocument.data());

                    await this.offlineTicketService.saveTicket(currentUserId, {
                        ...serverTicket,
                        isSynced: true,
                        databaseUpdatedAt: serverTicket.updatedAt,
                    });

                    return serverTicket;
                }
            } catch (error) {
                console.error('Helyi gyorsítótárazási hiba:', error);
            }

            return createdTicket;
        }

        await this.offlineTicketService.saveTicket(currentUserId, {
            ...createdTicket,
            isSynced: false,
            offlineAction: 'create',
            databaseUpdatedAt: null,
        });

        return createdTicket;
    }

    //aktuális felhasználóhoz tartozó aktív munkalapok lekérése
    async getActiveTicketsForCurrentUser(): Promise<Ticket[]> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (this.networkService.isOffline()) {
            if (currentUserProfile.role !== 'technician') {
                throw new Error('Offline működés csak szerelők számára érhető el.');
            }

            const localTickets = await this.offlineTicketService.getAllTickets(currentUserProfile.id);

            return localTickets.sort((firstTicket, secondTicket) => this.compareByUpdatedAtDescending(firstTicket, secondTicket));
        }

        if (currentUserProfile.role === 'admin') {
            return await this.getAllActiveTicketsFromServer();
        }

        const result = await this.syncUnsyncedTickets();

        return result.tickets;
    }

    //munkalap lekérése dokumentum ID alapján
    async getTicketByDocumentId(ticketDocumentId: string): Promise<Ticket | null> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (this.networkService.isOffline()) {
            if (currentUserProfile.role !== 'technician') {
                return null;
            }

            return await this.offlineTicketService.getTicketByDocumentId(currentUserProfile.id, ticketDocumentId);
        }

        const ticketDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId);
        const ticketDocumentSnapshot = await getDocFromServer(ticketDocumentReference);

        if (!ticketDocumentSnapshot.exists()) {
            return null;
        }

        return this.convertTicketDocument(ticketDocumentSnapshot.id, ticketDocumentSnapshot.data());
    }

    //munkalap lekérése munkalap azonosító alapján
    async getTicketByTicketId(ticketId: string): Promise<Ticket | null> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (this.networkService.isOffline()) {
            if (currentUserProfile.role !== 'technician') {
                return null;
            }

            return await this.offlineTicketService.getTicketByTicketId(currentUserProfile.id, ticketId);
        }

        const ticketsCollectionReference = collection(this.firestore, 'tickets');

        let ticketQuery = query(ticketsCollectionReference, where('ticketId', '==', ticketId), where('archived', '==', false));

        if (currentUserProfile.role === 'technician') {
            ticketQuery = query(ticketQuery, where('assignedTo', '==', currentUserProfile.id));
        }

        const ticket = await getDocsFromServer(ticketQuery);

        if (ticket.empty) {
            return null;
        }

        const firstTicketDocument = ticket.docs[0];

        return this.convertTicketDocument(firstTicketDocument.id, firstTicketDocument.data());
    }

    //munkalap lekérése hozzáférési kód alapján
    async getTicketByAccessCode(accessCode: string): Promise<Ticket | null> {
        if (!navigator.onLine) {
            throw new Error('A munkalap lekéréséhez internetkapcsolat szükséges.');
        }

        if (!/^[A-Za-z0-9]{20}$/.test(accessCode)) {
            return null;
        }

        try{
            const ticketDocumentReference = doc(this.firestore, 'tickets', accessCode);
            const ticketDocument = await getDocFromServer(ticketDocumentReference);

            if (!ticketDocument.exists()) {
                return null;
            }

            return this.convertTicketDocument(ticketDocument.id,ticketDocument.data());
        } catch (error) {
            if (error instanceof FirebaseError && error.code === 'permission-denied') {
                return null;
            }

            throw error;
        }
    }

    //munkalap adatainak módosítása
    async updateTicket(ticketDocumentId: string, input: UpdateTicketInput): Promise<void> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (currentUserProfile.role !== 'technician') {
            throw new Error('A munkalap adatait csak szerelő módosíthatja.');
        }

        if (this.syncPromise) {
            throw new Error('A szinkronizálás befejezéséig a munkalap nem módosítható.');
        }

        const userId = currentUserProfile.id;
        const isOffline = this.networkService.isOffline();

        const existingOfflineTicket = await this.offlineTicketService.getTicketByDocumentId(userId, ticketDocumentId);

        if (!isOffline && existingOfflineTicket?.isSynced === false) {
            throw new Error('A munkalapnak még vannak szinkronizálatlan módosításai.');
        }

        const currentTicket = await this.getTicketByDocumentId(ticketDocumentId);

        if (!currentTicket) {
            throw new Error('A munkalap nem található.');
        }

        if (currentTicket.archived) {
            throw new Error('Archivált munkalap nem módosítható.');
        }

        if (currentTicket.assignedTo !== userId) {
            throw new Error('Csak a saját munkalapjait módosíthatja.');
        }

        if (isOffline && currentTicket.status !== input.status) {
            throw new Error('Állapotváltáshoz internetkapcsolat szükséges.');
        }

        if (currentTicket.status !== input.status && !isValidStatusTransition(currentTicket.status, input.status)) {
            throw new Error('Nem engedélyezett állapotváltás.');
        }

        if (this.syncPromise) {
            throw new Error('A szinkronizálás befejezéséig a munkalap nem módosítható.');
        }

        const updatedTicket: Ticket = {
            ...currentTicket,
            ...input,
            updatedAt: new Date(),
        };

        if (!isOffline) {
            const ticketDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId);
            await updateDoc(ticketDocumentReference, {...input, updatedAt: serverTimestamp()});

            try {
                const ticketDocument = await getDocFromServer(ticketDocumentReference);

                if (ticketDocument.exists()) {
                    const serverTicket = this.convertTicketDocument(ticketDocument.id, ticketDocument.data() );

                    await this.offlineTicketService.saveTicket(userId, {
                        ...serverTicket,
                        isSynced: true,
                        databaseUpdatedAt: serverTicket.updatedAt,
                    });
                }
            } catch (error) {
                console.error('Helyi gyorsítótárazási hiba:', error);
            }

            return;
        }

        await this.offlineTicketService.saveTicket(userId, {
            ...updatedTicket,
            isSynced: false,
            offlineAction: existingOfflineTicket?.offlineAction === 'create'
                ? 'create'
                : 'update',
            databaseUpdatedAt: existingOfflineTicket?.isSynced === false
                ? existingOfflineTicket.databaseUpdatedAt
                : currentTicket.updatedAt,
        });
    }

    //munkalap szerelőhöz rendelése
    async assignTechnician(ticketDocumentId: string, technicianId: string | null): Promise<void> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (currentUserProfile.role !== 'admin') {
            throw new Error('Munkalapot csak adminisztrátor rendelhet szerelőhöz.');
        }

        if (this.networkService.isOffline()) {
            throw new Error('Munkalap hozzárendeléséhez internetkapcsolat szükséges.');
        }

        const ticketDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId);

        await updateDoc(ticketDocumentReference, {
            assignedTo: technicianId,
            updatedAt: serverTimestamp(),
        });
    }

    //munkalap archiválása
    async archiveTicket(ticketDocumentId: string): Promise<void> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (currentUserProfile.role !== 'admin') {
            throw new Error('Munkalapot csak adminisztrátor archiválhat.');
        }

        if (this.networkService.isOffline()) {
            throw new Error('Archiváláshoz internetkapcsolat szükséges.');
        }

        const ticketDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId);

        await updateDoc(ticketDocumentReference, {
            archived: true,
            updatedAt: serverTimestamp(),
        });
    }

    //helyileg mentett munkalapok szinkronizálása
    async syncUnsyncedTickets(): Promise<SyncResult> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (currentUserProfile.role !== 'technician' || this.networkService.isOffline()) {
            throw new Error('A szinkronizálás csak online szerelőként érhető el.');
        }

        const userId = currentUserProfile.id;

        if (this.syncPromise) {
            if (this.syncingUserId !== userId) {
                throw new Error('Másik szinkronizáció van folyamatban.');
            }

            return this.syncPromise;
        }

        this.syncingUserId = userId;
        this.syncPromise = this.syncTickets(userId);

        try {
            return await this.syncPromise;

        } finally {
            this.syncPromise = null;
            this.syncingUserId = null;
        }
    }

    //offline létrehozott munkalap szinkronizálása
    private async syncCreatedTicket(ticket: OfflineTicket): Promise<void> {
        const ticketDocumentReference = doc(this.firestore, 'tickets', ticket.id);

        await setDoc(ticketDocumentReference, {
            id: ticket.id,
            ticketId: ticket.ticketId,
            accessCode: ticket.accessCode,
            status: ticket.status,
            assignedTo: ticket.assignedTo,
            archived: ticket.archived,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            customerName: ticket.customerName,
            customerPhone: ticket.customerPhone,
            customerEmail: ticket.customerEmail,
            deviceType: ticket.deviceType,
            deviceName: ticket.deviceName,
            brand: ticket.brand,
            model: ticket.model,
            serialNumber: ticket.serialNumber,
            accessories: ticket.accessories,
            problemDescription: ticket.problemDescription,
            note: ticket.note,
        });
    }

    //offline módosított munkalap szinkronizálása
    private async syncUpdatedTicket(ticket: OfflineTicket): Promise<boolean> {
        const ticketDocumentReference = doc(this.firestore, 'tickets', ticket.id);

        return await runTransaction(this.firestore, async (transaction) => {
            const ticketDocument = await transaction.get(ticketDocumentReference);

            if (!ticketDocument.exists()) {
                throw new Error('A munkalap nem található.');
            }

            const serverTicket = this.convertTicketDocument(ticketDocument.id, ticketDocument.data());
            
            //szerveroldali változás esetén a helyi módosítás elvetése
            if (!ticket.databaseUpdatedAt || !serverTicket.updatedAt || serverTicket.updatedAt.getTime() !== ticket.databaseUpdatedAt.getTime()) {
                return true;
            }

            transaction.update(ticketDocumentReference, {
                customerName: ticket.customerName,
                customerPhone: ticket.customerPhone,
                customerEmail: ticket.customerEmail,
                deviceType: ticket.deviceType,
                deviceName: ticket.deviceName,
                brand: ticket.brand,
                model: ticket.model,
                serialNumber: ticket.serialNumber,
                accessories: ticket.accessories,
                problemDescription: ticket.problemDescription,
                note: ticket.note,
                updatedAt: serverTimestamp(),
            });

            return false;
        });
    }

    //szinkronizáció végrehajtása
    private async syncTickets(userId: string): Promise<SyncResult> {
        let synced = 0;
        let discarded = 0;
        let failed = 0;

        const unsyncedTickets = await this.offlineTicketService.getUnsyncedTickets(userId);

        let serverTickets = await this.getAssignedActiveTicketsFromServer(userId);

        for (const ticket of unsyncedTickets) {
            if (this.authService.getCurrentUserId() !== userId || this.networkService.isOffline()) {
                throw new Error('A szinkronizáció megszakadt.');
            }

            try {
                const existingServerTicket = serverTickets.find((serverTicket) => serverTicket.id === ticket.id);

                let serverWins = false;

                if (ticket.offlineAction === 'create') {
                    if (existingServerTicket) {
                        serverWins = true;
                    } else {
                        await this.syncCreatedTicket(ticket);
                    }
                } else if (ticket.offlineAction === 'update') {
                    if (!existingServerTicket) {
                        await this.offlineTicketService.deleteTicket(userId, ticket.id);
                        discarded++;
                        continue;
                    }

                    serverWins = await this.syncUpdatedTicket(ticket);
                } else {
                    throw new Error('Ismeretlen offline művelet.');
                }

                const ticketDocumentReference = doc(this.firestore, 'tickets', ticket.id);
                const ticketDocument = await getDocFromServer(ticketDocumentReference);

                if (!ticketDocument.exists()) {
                    throw new Error('A szerveroldali munkalap nem található.');
                }

                const serverTicket = this.convertTicketDocument(ticketDocument.id, ticketDocument.data());

                await this.offlineTicketService.saveTicket(userId, {
                    ...serverTicket,
                    isSynced: true,
                    databaseUpdatedAt: serverTicket.updatedAt,
                });

                if (serverWins) {
                    discarded++;
                } else {
                    synced++;
                }

            } catch (error) {
                console.error('Munkalap szinkronizálási hiba:', error);
                failed++;
            }
        }

        if (unsyncedTickets.length > 0) {
            serverTickets = await this.getAssignedActiveTicketsFromServer(userId);
        }

        if (this.authService.getCurrentUserId() !== userId) {
            throw new Error('A felhasználói munkamenet megváltozott.');
        }

        await this.offlineTicketService.refreshSyncedTickets(userId, serverTickets);

        return {
            synced,
            discarded,
            failed,
            tickets: serverTickets,
        };
    }

    //aktív munkalapok lekérése szerverről
    private async getAllActiveTicketsFromServer(): Promise<Ticket[]> {
        const ticketsCollectionReference = collection(this.firestore, 'tickets');
        const ticketQuery = query(ticketsCollectionReference, where('archived', '==', false));
        const tickets = await getDocsFromServer(ticketQuery);

        return tickets.docs
            .map((ticketDocument) =>
                this.convertTicketDocument(ticketDocument.id, ticketDocument.data()),
            )
            .sort((firstTicket, secondTicket) =>
                this.compareByUpdatedAtDescending(firstTicket, secondTicket),
            );
    }

    //szerelőhöz rendelt aktív munkalapok lekérése szerverről
    private async getAssignedActiveTicketsFromServer(technicianId: string): Promise<Ticket[]> {
        const ticketsCollectionReference = collection(this.firestore, 'tickets');
        const ticketQuery = query(ticketsCollectionReference, where('archived', '==', false), where('assignedTo', '==', technicianId));
        const tickets = await getDocsFromServer(ticketQuery);

        return tickets.docs
            .map((ticketDocument) =>
                this.convertTicketDocument(ticketDocument.id, ticketDocument.data()),
            )
            .sort((firstTicket, secondTicket) =>
                this.compareByUpdatedAtDescending(firstTicket, secondTicket),
            );
    }

    //dokumentum átalakítása alkalmazáson belüli modellé
    private convertTicketDocument(documentId: string, data: any): Ticket {
        return {
            id: documentId,
            ticketId: data['ticketId'] ?? '',
            accessCode: data['accessCode'] ?? '',
            status: data['status'] ?? 'received',
            assignedTo: data['assignedTo'] ?? null,
            archived: data['archived'] ?? false,
            createdAt: this.convertToDate(data['createdAt']),
            updatedAt: this.convertToDate(data['updatedAt']),
            customerName: data['customerName'] ?? '',
            customerPhone: data['customerPhone'] ?? '',
            customerEmail: data['customerEmail'] ?? '',
            deviceType: data['deviceType'] ?? '',
            deviceName: data['deviceName'] ?? '',
            brand: data['brand'] ?? '',
            model: data['model'] ?? '',
            serialNumber: data['serialNumber'] ?? '',
            accessories: data['accessories'] ?? '',
            problemDescription: data['problemDescription'] ?? '',
            note: data['note'] ?? '',
        };
    }

    //aktuális bejelentkezett felhasználói profil lekérése
    private getCurrentUserProfileOrThrow(): UserProfile {
        const currentUserProfile = this.authService.getCurrentUserProfile();

        if (!currentUserProfile) {
            throw new Error('A művelethez bejelentkezés szükséges.');
        }

        if (!currentUserProfile.active) {
            throw new Error('Az aktuális felhasználói fiók inaktív.');
        }

        return currentUserProfile;
    }

    //ticket azonosító generálása
    private createTicketId(): string {
        const currentYear = new Date().getFullYear();
        const randomNumber = doc(collection(this.firestore, 'tickets')).id.slice(10, 16);

        return `DC-${currentYear}-${randomNumber}`;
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

    //munkalapok rendezése
    private compareByUpdatedAtDescending(firstTicket: Ticket, secondTicket: Ticket): number {
        const firstTime = firstTicket.updatedAt?.getTime() ?? 0;
        const secondTime = secondTicket.updatedAt?.getTime() ?? 0;

        return secondTime - firstTime;
    }
}
