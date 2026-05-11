export type TicketStatus = 'received' | 'inDiagnostics' | 'underRepair' | 'ready' | 'closedUnsuccessfully' | 'pickedUp' | 'notPickedUp';

export interface TicketStatusOption {
    value: TicketStatus;
    label: string;
}

export const ticketStatusOptions: TicketStatusOption[] = [
    { value: 'received', label: 'Felvéve' },
    { value: 'inDiagnostics', label: 'Diagnosztika alatt' },
    { value: 'underRepair', label: 'Javítás alatt' },
    { value: 'ready', label: 'Kész' },
    { value: 'closedUnsuccessfully', label: 'Lezárva sikertelenül' },
    { value: 'pickedUp', label: 'Átvett' },
    { value: 'notPickedUp', label: 'Nem átvett' },
];

//Engedélyezett átmenetek
export const allowedStatusTransitions: Record<TicketStatus, TicketStatus[]> = {
    received: ['inDiagnostics'],

    inDiagnostics: [
        'underRepair',
        'closedUnsuccessfully',
    ],

    underRepair: [
        'ready',
        'closedUnsuccessfully',
    ],

    ready: [
        'pickedUp',
        'notPickedUp',
    ],

    closedUnsuccessfully: [
        'pickedUp',
        'notPickedUp',
    ],

    pickedUp: [],
    notPickedUp: [],
};

//Az átmenetek átalakítása címkékre
export function getTicketStatusLabel(status: TicketStatus): string {
    const statusOption = ticketStatusOptions.find(option => option.value === status);
    return statusOption?.label ?? 'Ismeretlen állapot';
}

//Lehetséges következő állapotok lekérése
export function getNextTicketStatuses(currentStatus: TicketStatus): TicketStatusOption[] {
    const nextStatuses = allowedStatusTransitions[currentStatus];
    return ticketStatusOptions.filter(option =>nextStatuses.includes(option.value));
}

//Állapotátmenet érvényességének ellenőrzése
export function isValidStatusTransition(currentStatus: TicketStatus, nextStatus: TicketStatus): boolean {
    return allowedStatusTransitions[currentStatus].includes(nextStatus);
}
