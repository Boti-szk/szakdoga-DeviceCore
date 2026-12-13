import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Ticket } from '../../models/ticket.model';
import { TicketStatus, getTicketStatusLabel, ticketStatusOptions } from '../../models/ticket-status.model';

import { AuthService } from '../../services/auth.service';
import { TicketService } from '../../services/ticket.service';

interface TicketCard {
    id: string;
    ticketId: string;
    deviceName: string;
    deviceType: string;
    customerName: string;
    technicianName: string;
    status: TicketStatus;
    statusLabel: string;
    updatedAt: string;
}

@Component({
    selector: 'app-dashboard',
    imports: [RouterLink],
    templateUrl: './dashboard.html',
    styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
    private ticketService = inject(TicketService);
    private authService = inject(AuthService);

    ticketCards: TicketCard[] = [];
    filteredTicketCards: TicketCard[] = [];

    searchText = '';
    selectedStatus: TicketStatus | 'allStatuses' = 'allStatuses';
    statusOptions = ticketStatusOptions;

    isLoading = false;
    pageMessage = '';
    pageMessageType: 'warning' | 'error' = 'error';

    get isAdmin(): boolean {
        return this.authService.isAdmin();
    }

    //adatok betöltése
    async ngOnInit(): Promise<void> {
        await this.loadTickets();
    }

    //munkalapok betöltése és megjelenítése
    async loadTickets(): Promise<void> {
        this.isLoading = true;
        this.pageMessage = '';

        try {
            const loadedTickets = await this.ticketService.getActiveTicketsForCurrentUser();

            const ticketCardPromises = loadedTickets.map((ticket) => this.createTicketCard(ticket));
            this.ticketCards = await Promise.all(ticketCardPromises);

            this.applyFilters();

            if (this.ticketCards.length === 0) {
                this.pageMessage = 'Nincs megjeleníthető munkalap.';
                this.pageMessageType = 'warning';
            }

        } catch (error) {
            console.error('Munkalapok betöltési hiba:', error);
            this.pageMessage = 'Hiba történt a munkalapok betöltése során.';
            this.pageMessageType = 'error';

        } finally {
            this.isLoading = false;
        }
    }

    //keresőszöveg kezelése
    searchTextChange(event: Event): void {
        const inputElement = event.target as HTMLInputElement;

        this.searchText = inputElement.value;
        this.applyFilters();
    }

    //állapotszűrő kezelése
    statusChange(event: Event): void {
        const selectElement = event.target as HTMLSelectElement;

        this.selectedStatus = selectElement.value as TicketStatus | 'allStatuses';
        this.applyFilters();
    }
    

    //keresés és állapotszűrés
    private applyFilters(): void {
        const normalizedSearchText = this.searchText.trim().toLowerCase();

        this.filteredTicketCards = this.ticketCards.filter((ticketcard) => {
            const matchesStatus = this.selectedStatus === 'allStatuses' || ticketcard.status === this.selectedStatus;

            const matchesSearch =
                !normalizedSearchText ||
                ticketcard.ticketId.toLowerCase().includes(normalizedSearchText) ||
                ticketcard.customerName.toLowerCase().includes(normalizedSearchText) ||
                ticketcard.deviceName.toLowerCase().includes(normalizedSearchText) ||
                ticketcard.deviceType.toLowerCase().includes(normalizedSearchText);

            return matchesStatus && matchesSearch;
        });

        if (this.ticketCards.length > 0 && this.filteredTicketCards.length === 0) {
            this.pageMessage = 'Nincs a szűrésnek megfelelő munkalap.';
            this.pageMessageType = 'warning';
            
        } else if (this.ticketCards.length > 0) {
            this.pageMessage = '';
        }
    }

    //munkalap átalakítása a dashboard kártyához
    private async createTicketCard(ticket: Ticket): Promise<TicketCard> {
        const technicianName = this.isAdmin ? await this.getTechnicianName(ticket.assignedTo) : '';

        return {
            id: ticket.id,
            ticketId: ticket.ticketId,
            deviceName: ticket.deviceName,
            deviceType: ticket.deviceType,
            customerName: ticket.customerName,
            technicianName,
            status: ticket.status,
            statusLabel: getTicketStatusLabel(ticket.status),
            updatedAt: this.formatDate(ticket.updatedAt),
        };
    }

    //szerelő nevének lekérése
    private async getTechnicianName(technicianId: string | null): Promise<string> {
        if (!technicianId) {
            return 'Nincs hozzárendelve';
        }

        try {
            const technicianProfile = await this.authService.getUserProfile(technicianId);
            return technicianProfile?.name ?? 'Ismeretlen szerelő';
        } catch {
            return 'Ismeretlen szerelő';
        }
    }

    //dátum formázása
    private formatDate(date: Date | null): string {
        if (!date) {
            return '-';
        }

        return date.toLocaleString('hu-HU', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });
    }
}
