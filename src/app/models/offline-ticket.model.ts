import { Ticket } from './ticket.model';

export type OfflineTicketAction = 'create' | 'update';

export interface OfflineTicket extends Ticket {
    isSynced: boolean;
    offlineAction?: OfflineTicketAction;
    databaseUpdatedAt?: Date | null;
}

export interface SyncResult {
    synced: number;
    discarded: number;
    failed: number;
    tickets: Ticket[];
}