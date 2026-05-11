import { Injectable, inject } from '@angular/core';
import { Firestore, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from '@angular/fire/firestore';

import { AuthService } from './auth.service';
import { NetworkService } from './network.service';
import { OfflineTicket, OfflineTicketService } from './offline-ticket.service';

import { CreateTicketInput, Ticket, UpdateTicketInput } from '../models/ticket.model';
import { isValidStatusTransition } from '../models/ticket-status.model';
import { UserProfile } from '../models/user-profile.model';

@Injectable({
    providedIn: 'root',
})
export class TicketService {
    private firestore = inject(Firestore);
    private authService = inject(AuthService);
    private networkService = inject(NetworkService);
    private offlineTicketService = inject(OfflineTicketService);

    //új munkalap létrehozása
    async createTicket(input: CreateTicketInput): Promise<Ticket> {
        const currentUserId = this.authService.getCurrentUserId();

        if (!currentUserId) {
            throw new Error('A munkalap létrehozásához bejelentkezés szükséges.');
        }

        const currentUserProfile = this.authService.getCurrentUserProfileSnapshot();

        if (!currentUserProfile || !currentUserProfile.active) {
            throw new Error('Nincs aktív bejelentkezett felhasználó.');
        }

        const ticketDocumentReference = doc(collection(this.firestore, 'tickets'));
        const ticketId = this.networkService.isOnline() ? await this.createUniqueTicketId() : this.createTicketId();

        const createdTicket: Ticket = {
            id: ticketDocumentReference.id,
            ticketId,
            status: 'received',
            assignedTo: currentUserProfile.role === 'technician' ? currentUserId : null,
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

            await this.offlineTicketService.saveTicket({
                ...createdTicket,
                isSynced: true,
            });

            return createdTicket;
        }

        await this.offlineTicketService.saveTicket({
            ...createdTicket,
            isSynced: false,
            offlineAction: 'create',
        });

        return createdTicket;
    }

    //aktuális felhasználóhoz tartozó aktív munkalapok lekérése
    async getActiveTicketsForCurrentUser(): Promise<Ticket[]> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (this.networkService.isOffline()) {
            const localTickets = await this.offlineTicketService.getAllTickets();
            return this.filterTicketsForUser(localTickets, currentUserProfile);
        }

        await this.syncUnsyncedTickets();

        const serverTickets = currentUserProfile.role === 'admin'
            ? await this.getAllActiveTicketsFromServer()
            : await this.getAssignedActiveTicketsFromServer(currentUserProfile.id);

        await this.offlineTicketService.clearAllTickets();

        await this.offlineTicketService.saveTickets(
            serverTickets.map(ticket => ({
                ...ticket,
                isSynced: true,
            }))
        );

        return serverTickets;
    }

    //munkalap lekérése dokumentum ID alapján
    async getTicketByDocumentId(ticketDocumentId: string): Promise<Ticket | null> {
        if (this.networkService.isOffline()) {
            const localTickets = await this.offlineTicketService.getAllTickets();
            return localTickets.find(ticket => ticket.id === ticketDocumentId) ?? null;
        }

        const ticketDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId);
        const ticketDocumentSnapshot = await getDoc(ticketDocumentReference);

        if (!ticketDocumentSnapshot.exists()) {
            return null;
        }

        const ticket = this.convertTicketDocument(ticketDocumentSnapshot.id, ticketDocumentSnapshot.data());

        await this.offlineTicketService.saveTicket({
            ...ticket,
            isSynced: true,
        });

        return ticket;
    }

    //munkalap lekérése publikus ticket ID alapján
    async getTicketByTicketId(ticketId: string): Promise<Ticket | null> {
        if (this.networkService.isOffline()) {
            return this.offlineTicketService.getTicketByTicketId(ticketId);
        }

        const ticketsCollectionReference = collection(this.firestore, 'tickets');
        const ticketQuery = query(ticketsCollectionReference, where('ticketId', '==', ticketId));
        const ticketSnapshot = await getDocs(ticketQuery);

        if (ticketSnapshot.empty) {
            return null;
        }

        const firstTicketDocument = ticketSnapshot.docs[0];
        const ticket = this.convertTicketDocument(firstTicketDocument.id, firstTicketDocument.data());

        await this.offlineTicketService.saveTicket({
            ...ticket,
            isSynced: true,
        });

        return ticket;
    }

    //munkalap adatainak módosítása
    async updateTicket(ticketDocumentId: string, input: UpdateTicketInput): Promise<void> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (currentUserProfile.role !== 'technician') {
            throw new Error('A munkalap adatait csak szerelő módosíthatja.');
        }

        const currentTicket = await this.getTicketByDocumentId(ticketDocumentId);

        if (!currentTicket) {
            throw new Error('A munkalap nem található.');
        }

        if (currentTicket.archived) {
            throw new Error('Archivált munkalap nem módosítható.');
        }

        if (currentTicket.assignedTo !== currentUserProfile.id) {
            throw new Error('Csak a hozzád rendelt munkalapot módosíthatod.');
        }

        if (currentTicket.status !== input.status && !isValidStatusTransition(currentTicket.status, input.status)) {
            throw new Error('Nem engedélyezett állapotváltás.');
        }

        const updatedTicket: Ticket = {
            ...currentTicket,
            status: input.status,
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
            updatedAt: new Date(),
        };

        if (this.networkService.isOnline()) {
            const ticketDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId);

            await updateDoc(ticketDocumentReference, {
                status: input.status,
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
                updatedAt: serverTimestamp(),
            });

            await this.offlineTicketService.saveTicket({
                ...updatedTicket,
                isSynced: true,
            });

            return;
        }

        const existingOfflineTicket = await this.offlineTicketService.getTicketByTicketId(currentTicket.ticketId);

        await this.offlineTicketService.saveTicket({
            ...updatedTicket,
            isSynced: false,
            offlineAction: existingOfflineTicket?.offlineAction === 'create' ? 'create' : 'update',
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
    async syncUnsyncedTickets(): Promise<void> {
        const unsyncedTickets = await this.offlineTicketService.getUnsyncedTickets();

        for (const ticket of unsyncedTickets) {
            try {
                if (ticket.offlineAction === 'create') {
                    await this.syncCreatedTicket(ticket);
                }

                if (ticket.offlineAction === 'update') {
                    await this.syncUpdatedTicket(ticket);
                }
            }
            catch (error) {
                console.error('Offline munkalap szinkronizálási hiba:', error);
            }
        }
    }

    //offline létrehozott munkalap szinkronizálása
    private async syncCreatedTicket(ticket: OfflineTicket): Promise<void> {
        let ticketId = ticket.ticketId;

        if (await this.ticketIdExists(ticketId)) {
            ticketId = await this.createUniqueTicketId();
        }

        const ticketDocumentReference = doc(this.firestore, 'tickets', ticket.id);

        await setDoc(ticketDocumentReference, {
            id: ticket.id,
            ticketId,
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

        await this.offlineTicketService.saveTicket({
            ...ticket,
            ticketId,
            isSynced: true,
            offlineAction: undefined,
        });
    }

    //offline módosított munkalap szinkronizálása
    private async syncUpdatedTicket(ticket: OfflineTicket): Promise<void> {
        const serverTicket = await this.getTicketByDocumentId(ticket.id);

        if (!serverTicket) {
            return;
        }

        if (serverTicket.updatedAt && ticket.updatedAt && serverTicket.updatedAt.getTime() > ticket.updatedAt.getTime()) {
            await this.offlineTicketService.saveTicket({
                ...serverTicket,
                isSynced: true,
            });

            return;
        }

        const ticketDocumentReference = doc(this.firestore, 'tickets', ticket.id);

        await updateDoc(ticketDocumentReference, {
            status: ticket.status,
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

        await this.offlineTicketService.saveTicket({
            ...ticket,
            isSynced: true,
            offlineAction: undefined,
        });
    }

    //munkalapok szűrése aktuális felhasználó alapján
    private filterTicketsForUser(tickets: OfflineTicket[], currentUserProfile: UserProfile): Ticket[] {
        const activeTickets = tickets.filter(ticket => !ticket.archived);

        if (currentUserProfile.role === 'admin') {
            return activeTickets.sort((firstTicket, secondTicket) => this.compareByUpdatedAtDescending(firstTicket, secondTicket));
        }

        return activeTickets
            .filter(ticket => ticket.assignedTo === currentUserProfile.id)
            .sort((firstTicket, secondTicket) => this.compareByUpdatedAtDescending(firstTicket, secondTicket));
    }

    //összes aktív munkalap lekérése szerverről
    private async getAllActiveTicketsFromServer(): Promise<Ticket[]> {
        const ticketsCollectionReference = collection(this.firestore, 'tickets');
        const ticketQuery = query(ticketsCollectionReference, where('archived', '==', false));
        const ticketSnapshot = await getDocs(ticketQuery);

        return ticketSnapshot.docs
            .map(ticketDocument => this.convertTicketDocument(ticketDocument.id, ticketDocument.data()))
            .sort((firstTicket, secondTicket) => this.compareByUpdatedAtDescending(firstTicket, secondTicket));
    }

    //szerelőhöz rendelt aktív munkalapok lekérése szerverről
    private async getAssignedActiveTicketsFromServer(technicianId: string): Promise<Ticket[]> {
        const ticketsCollectionReference = collection(this.firestore, 'tickets');
        const ticketQuery = query(ticketsCollectionReference, where('archived', '==', false), where('assignedTo', '==', technicianId));
        const ticketSnapshot = await getDocs(ticketQuery);

        return ticketSnapshot.docs
            .map(ticketDocument => this.convertTicketDocument(ticketDocument.id, ticketDocument.data()))
            .sort((firstTicket, secondTicket) => this.compareByUpdatedAtDescending(firstTicket, secondTicket));
    }

    //dokumentum átalakítása alkalmazáson belüli modellé
    private convertTicketDocument(documentId: string, data: any): Ticket {
        return {
            id: documentId,
            ticketId: data['ticketId'] ?? '',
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
        const currentUserProfile = this.authService.getCurrentUserProfileSnapshot();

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
        const randomNumber = Math.floor(1000 + Math.random() * 9000);

        return `DC-${currentYear}-${randomNumber}`;
    }

    //egyedi ticket azonosító generálása
    private async createUniqueTicketId(): Promise<string> {
        let generatedTicketId = this.createTicketId();
        let ticketAlreadyExists = await this.ticketIdExists(generatedTicketId);

        while (ticketAlreadyExists) {
            generatedTicketId = this.createTicketId();
            ticketAlreadyExists = await this.ticketIdExists(generatedTicketId);
        }

        return generatedTicketId;
    }

    //ticket azonosító létezésének ellenőrzése
    private async ticketIdExists(ticketId: string): Promise<boolean> {
        const ticketsCollectionReference = collection(this.firestore, 'tickets');
        const ticketQuery = query(ticketsCollectionReference, where('ticketId', '==', ticketId));
        const ticketSnapshot = await getDocs(ticketQuery);

        return !ticketSnapshot.empty;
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

    //munkalapok rendezése
    private compareByUpdatedAtDescending(firstTicket: Ticket, secondTicket: Ticket): number {
        const firstTime = firstTicket.updatedAt?.getTime() ?? 0;
        const secondTime = secondTicket.updatedAt?.getTime() ?? 0;

        return secondTime - firstTime;
    }
}