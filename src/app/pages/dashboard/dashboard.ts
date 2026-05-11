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

  tickets: TicketCard[] = [];
  filteredTickets: TicketCard[] = [];

  searchText = '';
  selectedStatus: TicketStatus | 'allStatuses' = 'allStatuses';

  statusOptions = ticketStatusOptions;

  isLoading = false;
  pageMessage = '';

  get isAdmin(): boolean {
    return this.authService.isAdmin();
  }

  async ngOnInit(): Promise<void> {
    await this.loadTickets();
  }

  //munkalapok betöltése és megjelenítése
  async loadTickets(): Promise<void> {
    this.isLoading = true;
    this.pageMessage = '';

    try {
      const loadedTickets = await this.ticketService.getActiveTicketsForCurrentUser();

      this.tickets = await Promise.all(
        loadedTickets.map(ticket => this.createTicketCard(ticket))
      );

      this.applyFilters();

      if (this.tickets.length === 0) {
        this.pageMessage = 'Jelenleg nincs megjeleníthető munkalap.';
      }
    }
    catch (error) {
      console.error('Munkalapok betöltési hiba:', error);
      this.pageMessage = 'Hiba történt a munkalapok betöltése során.';
    }
    finally {
      this.isLoading = false;
    }
  }

  //keresőszöveg változásának kezelése
  onSearchTextChange(event: Event): void {
    const inputElement = event.target as HTMLInputElement;

    this.searchText = inputElement.value;
    this.applyFilters();
  }

  //állapotszűrő változásának kezelése
  onStatusChange(event: Event): void {
    const selectElement = event.target as HTMLSelectElement;

    this.selectedStatus = selectElement.value as TicketStatus | 'allStatuses';
    this.applyFilters();
  }

  //munkalap archiválása
  async archiveTicket(ticket: TicketCard): Promise<void> {
    if (!this.isAdmin) {
      return;
    }

    const confirmed = confirm(`Biztosan archiválod ezt a munkalapot? (${ticket.ticketId})`);

    if (!confirmed) {
      return;
    }

    try {
      await this.ticketService.archiveTicket(ticket.id);
      this.pageMessage = 'Munkalap archiválva.';
      await this.loadTickets();
    }
    catch (error) {
      console.error('Archiválási hiba:', error);
      this.pageMessage = 'Hiba történt az archiválás során.';
    }
  }

  //keresés és állapotszűrés
  private applyFilters(): void {
    const normalizedSearchText = this.searchText.trim().toLowerCase();

    this.filteredTickets = this.tickets.filter(ticket => {
      const matchesStatus = this.selectedStatus === 'allStatuses' || ticket.status === this.selectedStatus;

      const matchesSearch =
        !normalizedSearchText ||
        ticket.ticketId.toLowerCase().includes(normalizedSearchText) ||
        ticket.customerName.toLowerCase().includes(normalizedSearchText) ||
        ticket.deviceName.toLowerCase().includes(normalizedSearchText) ||
        ticket.deviceType.toLowerCase().includes(normalizedSearchText);

      return matchesStatus && matchesSearch;
    });

    if (this.tickets.length > 0 && this.filteredTickets.length === 0) {
      this.pageMessage = 'Nincs a szűrésnek megfelelő munkalap.';
    }
    else if (this.tickets.length > 0) {
      this.pageMessage = '';
    }
  }

  //munkalap átalakítása a dashboard kártyához
  private async createTicketCard(ticket: Ticket): Promise<TicketCard> {
    const technicianName = await this.getTechnicianName(ticket.assignedTo);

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
    }
    catch {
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