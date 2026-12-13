import { Injectable } from '@angular/core';

import { Ticket } from '../models/ticket.model';
import { OfflineTicket } from '../models/offline-ticket.model';

@Injectable({
    providedIn: 'root',
})
export class OfflineTicketService {
    private readonly databaseName = 'DeviceCoreOfflineDB';
    private readonly databaseVersion = 1;
    private readonly ticketStoreName = 'tickets';

    //indexedDB adatbázis megnyitása
    private async getDatabase(userId: string): Promise<IDBDatabase> {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.databaseName + '-' + userId, this.databaseVersion);

            request.onupgradeneeded = () => {
                const database = request.result;

                if (!database.objectStoreNames.contains(this.ticketStoreName)) {
                    database.createObjectStore(this.ticketStoreName, {
                    keyPath: 'id'
                    });
                }
            };

            request.onsuccess = () => {
                resolve(request.result);
            };

            request.onerror = () => {
                reject(new Error('Nem sikerült megnyitni az offline adatbázist.'));
            };
        });
    }

    //összes saját helyi munkalap lekérése
    async getAllTickets(userId: string): Promise<OfflineTicket[]> {
        const database = await this.getDatabase(userId);

        try {
            return await new Promise<OfflineTicket[]>((resolve, reject) => {
                const transaction = database.transaction(this.ticketStoreName, 'readonly');
                const store = transaction.objectStore(this.ticketStoreName);
                const request = store.getAll();

                request.onsuccess = () => {
                    const tickets = request.result as OfflineTicket[];

                    resolve(tickets.filter((ticket) => ticket.assignedTo === userId && !ticket.archived));
                };

                request.onerror = () => {
                    reject(new Error('Nem sikerült betölteni a helyi munkalapokat.'));
                };
            });

        } finally{
            database.close();
        }
    }

    //helyileg tárolt munkalap lekérése dokumentum azonosító alapján
    async getTicketByDocumentId(userId: string, documentId: string): Promise<OfflineTicket | null> {
        const tickets = await this.getAllTickets(userId);

        return tickets.find((ticket) => ticket.id === documentId) ?? null;
    }

    //helyileg tárolt munkalap lekérése munkalap azonosító alapján
    async getTicketByTicketId(userId: string, ticketId: string): Promise<OfflineTicket | null> {
        const tickets = await this.getAllTickets(userId);

        return tickets.find((ticket) => ticket.ticketId === ticketId) ?? null;
    }

    //nem szinkronizált munkalapok lekérése
    async getUnsyncedTickets(userId: string): Promise<OfflineTicket[]> {
        const tickets = await this.getAllTickets(userId);

        return tickets.filter((ticket) => ticket.isSynced === false);
    }

    //munkalap mentése helyi adatbázisba
    async saveTicket(userId: string, ticket: OfflineTicket): Promise<void> {
        if (ticket.assignedTo !== userId || ticket.archived) {
            throw new Error('A munkalap nem tárolható ennél a szerelőnél.');
        }

        const database = await this.getDatabase(userId);

        try {
            await new Promise<void>((resolve, reject) => {
                const transaction = database.transaction(this.ticketStoreName, 'readwrite');
                const store = transaction.objectStore(this.ticketStoreName);

                store.put(ticket);

                transaction.oncomplete = () => resolve();
                transaction.onabort = () => reject(new Error('Helyi mentési hiba.'));
            });

        } finally {
            database.close();
        }
    }

    //szinkronizált helyi munkalapok frissítése
    async refreshSyncedTickets(userId: string, serverTickets: Ticket[]): Promise<void> {
        const database = await this.getDatabase(userId);

        try {
            await new Promise<void>((resolve, reject) => {
                const transaction = database.transaction(this.ticketStoreName, 'readwrite');
                const store = transaction.objectStore(this.ticketStoreName);
                const request = store.getAll();

                request.onsuccess = () => {
                    const localTickets = request.result as OfflineTicket[];
                    const unsyncedTickets = localTickets.filter(ticket => !ticket.isSynced);

                    store.clear();

                    for (const ticket of serverTickets) {
                        if (ticket.assignedTo === userId && !ticket.archived) {
                            store.put({ ...ticket, isSynced: true, databaseUpdatedAt: ticket.updatedAt });
                        }
                    }

                    for (const ticket of unsyncedTickets) {
                        store.put(ticket);
                    }
                };

                transaction.oncomplete = () => resolve();
                transaction.onabort = () => reject(new Error('Helyi frissítési hiba.'));
            });

        } finally {
            database.close();
        }
    }

    //munkalap eltávolítása a helyi tárolóból
    async deleteTicket(userId: string, documentId: string): Promise<void> {
        const database = await this.getDatabase(userId);

        try {
            await new Promise<void>((resolve, reject) => {
                const transaction = database.transaction(this.ticketStoreName, 'readwrite');
                const store = transaction.objectStore(this.ticketStoreName);

                store.delete(documentId);

                transaction.oncomplete = () => resolve();
                transaction.onabort = () => reject(new Error('Helyi törlési hiba.'));
            });

        } finally {
            database.close();
        }
    }
}
