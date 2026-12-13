import { TicketStatus } from './ticket-status.model';

export interface Ticket {
    id: string;
    ticketId: string;
    accessCode: string;
    status: TicketStatus;
    assignedTo: string | null;
    archived: boolean;
    createdAt: Date | null;
    updatedAt: Date | null;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    deviceType: string;
    deviceName: string;
    brand: string;
    model: string;
    serialNumber: string;
    accessories: string;
    problemDescription: string;
    note: string;
}

export interface CreateTicketInput {
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    deviceType: string;
    deviceName: string;
    brand: string;
    model: string;
    serialNumber: string;
    accessories: string;
    problemDescription: string;
    note: string;
}

export interface UpdateTicketInput {
    status: TicketStatus;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    deviceType: string;
    deviceName: string;
    brand: string;
    model: string;
    serialNumber: string;
    accessories: string;
    problemDescription: string;
    note: string;
}
