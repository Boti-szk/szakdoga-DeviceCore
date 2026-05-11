import { Injectable } from '@angular/core';
import { Ticket } from '../models/ticket.model';

export type OfflineTicketAction = 'create' | 'update';

export interface OfflineTicket extends Ticket {
    isSynced: boolean;
    offlineAction?: OfflineTicketAction;
}

@Injectable({
    providedIn: 'root',
})
export class OfflineTicketService {
    private db: IDBDatabase | null = null;

    private readonly databaseName = 'DeviceCoreOfflineDB';
    private readonly databaseVersion = 1;
    private readonly ticketStoreName = 'tickets';

    constructor() { this.initIndexedDB(); }

    //indexedDB inicializálása
    private initIndexedDB(): void {
        const request = indexedDB.open(this.databaseName, this.databaseVersion);

        request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
            const database = (event.target as IDBOpenDBRequest).result;

            if (!database.objectStoreNames.contains(this.ticketStoreName)) {
                database.createObjectStore(this.ticketStoreName, { keyPath: 'id' });
            }
        };

        request.onsuccess = (event: Event) => {
            this.db = (event.target as IDBOpenDBRequest).result;
            console.log('Offline ticket adatbázis készen áll.');
        };

        request.onerror = () => {
            console.error('Hiba történt az offline adatbázis megnyitásakor.');
        };
    }

    //összes helyi munkalap lekérése
    async getAllTickets(): Promise<OfflineTicket[]> {
        const database = await this.getDatabase();

        return new Promise((resolve, reject) => {
            const transaction = database.transaction(this.ticketStoreName, 'readonly');
            const store = transaction.objectStore(this.ticketStoreName);
            const request = store.getAll();

            request.onsuccess = () => {
                resolve(request.result as OfflineTicket[]);
            };

            request.onerror = () => {
                reject('Nem sikerült betölteni a helyi munkalapokat.');
            };
        });
    }

    //helyileg tárolt munkalap lekérése ticketId alapján
    async getTicketByTicketId(ticketId: string): Promise<OfflineTicket | null> {
        const tickets = await this.getAllTickets();

        return tickets.find(ticket => ticket.ticketId === ticketId) ?? null;
    }

    //még nem szinkronizált munkalapok lekérése
    async getUnsyncedTickets(): Promise<OfflineTicket[]> {
        const tickets = await this.getAllTickets();

        return tickets.filter(ticket => ticket.isSynced === false);
    }

    //munkalap mentése helyi adatbázisba
    async saveTicket(ticket: OfflineTicket): Promise<void> {
        const database = await this.getDatabase();

        return new Promise((resolve, reject) => {
            const transaction = database.transaction(this.ticketStoreName, 'readwrite');
            const store = transaction.objectStore(this.ticketStoreName);
            const request = store.put(ticket);

            request.onsuccess = () => {
                resolve();
            };

            request.onerror = () => {
                reject('Nem sikerült helyileg menteni a munkalapot.');
            };
        });
    }

    //több munkalap mentése helyi adatbázisba
    async saveTickets(tickets: OfflineTicket[]): Promise<void> {
        for (const ticket of tickets) {
            await this.saveTicket(ticket);
        }
    }

    //munkalap szinkronizáltként jelölése
    async markTicketAsSynced(ticketId: string): Promise<void> {
        const ticket = await this.getTicketByTicketId(ticketId);

        if (!ticket) {
            return;
        }

        await this.saveTicket({
            ...ticket,
            isSynced: true,
            offlineAction: undefined,
        });
    }

    //helyi munkalapok törlése
    async clearAllTickets(): Promise<void> {
        const database = await this.getDatabase();

        return new Promise((resolve, reject) => {
            const transaction = database.transaction(this.ticketStoreName, 'readwrite');
            const store = transaction.objectStore(this.ticketStoreName);
            const request = store.clear();

            request.onsuccess = () => {
                resolve();
            };

            request.onerror = () => {
                reject('Nem sikerült törölni a helyi munkalapokat.');
            };
        });
    }

    //indexedDB adatbázis lekérése
    private async getDatabase(): Promise<IDBDatabase> {
        if (this.db) {
            return this.db;
        }

        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.databaseName, this.databaseVersion);

            request.onsuccess = (event: Event) => {
                this.db = (event.target as IDBOpenDBRequest).result;
                resolve(this.db);
            };

            request.onerror = () => {
                reject('Nem sikerült megnyitni az offline adatbázist.');
            };
        });
    }
}