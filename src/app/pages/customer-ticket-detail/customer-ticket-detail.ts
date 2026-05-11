import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { ApprovalItem, ApprovalStatus, getApprovalStatusLabel } from '../../models/approval-item.model';
import { Ticket } from '../../models/ticket.model';
import { TicketStatus, getTicketStatusLabel } from '../../models/ticket-status.model';
import { ApprovalItemService } from '../../services/approval-item.service';
import { TicketService } from '../../services/ticket.service';

@Component({
  selector: 'app-customer-ticket-detail',
  templateUrl: './customer-ticket-detail.html',
  styleUrl: './customer-ticket-detail.scss',
})

export class CustomerTicketDetail implements OnInit {
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  private ticketService = inject(TicketService);
  private approvalItemService = inject(ApprovalItemService);

  ticket: Ticket | null = null;
  approvalItems: ApprovalItem[] = [];

  ticketId = '';
  ticketDocumentId = '';

  approvalMessage = '';
  pageMessage = '';
  isLoading = false;
  isResponding = false;

  get currentPendingItem(): ApprovalItem | undefined {
    return this.approvalItems.find(item => item.status === 'pending');
  }

  get closedApprovalItems(): ApprovalItem[] {
    return this.approvalItems.filter(item => item.status === 'accepted' || item.status === 'rejected');
  }

  get pendingApprovalItems(): ApprovalItem[] {
    return this.approvalItems.filter(item => item.status === 'pending');
  }

  async ngOnInit(): Promise<void> {
    this.ticketId = this.route.snapshot.paramMap.get('ticketId') ?? '';

    if (!this.ticketId) {
      this.pageMessage = 'A munkalap azonosítója hiányzik.';
      return;
    }

    await this.loadTicket();
  }

  //ügyféloldali munkalapadatok betöltése
  async loadTicket(): Promise<void> {
    this.isLoading = true;
    this.pageMessage = '';
    this.approvalMessage = '';

    try {
      const loadedTicket = await this.ticketService.getTicketByTicketId(this.ticketId);

      if (!loadedTicket || loadedTicket.archived) {
        this.pageMessage = 'A munkalap nem található.';
        return;
      }

      this.ticket = loadedTicket;
      this.ticketDocumentId = loadedTicket.id;
      this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);
    }
    catch (error) {
      console.error('Ügyféloldali munkalap betöltési hiba:', error);
      this.pageMessage = 'Hiba történt a munkalap betöltése során.';
    }
    finally {
      this.isLoading = false;
    }
  }

  //tétel elfogadása
  async acceptApprovalItem(itemId: string): Promise<void> {
    await this.respondToApprovalItem(itemId, 'accepted');
  }

  //tétel elutasítása
  async rejectApprovalItem(itemId: string): Promise<void> {
    await this.respondToApprovalItem(itemId, 'rejected');
  }

  //ügyfél válaszának rögzítése
  private async respondToApprovalItem(itemId: string, response: 'accepted' | 'rejected'): Promise<void> {
    this.approvalMessage = '';

    if (!this.ticketDocumentId) {
      this.approvalMessage = 'A művelet nem hajtható végre.';
      return;
    }

    if (!navigator.onLine) {
      this.approvalMessage = 'A jóváhagyáshoz internetkapcsolat szükséges.';
      return;
    }

    this.isResponding = true;

    try {
      if (response === 'accepted') {
        await this.approvalItemService.acceptApprovalItem(this.ticketDocumentId, itemId);
        this.approvalMessage = 'A tétel elfogadása rögzítve.';
      }
      else {
        await this.approvalItemService.rejectApprovalItem(this.ticketDocumentId, itemId);
        this.approvalMessage = 'A tétel elutasítása rögzítve.';
      }

      this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);
    }
    catch (error) {
      console.error('Ügyféloldali jóváhagyási hiba:', error);
      this.approvalMessage = 'Hiba történt a válasz rögzítése során.';
    }
    finally {
      this.isResponding = false;
    }
  }

  //visszalépés a keresőoldalra
  goBackToSearch(): void {
    this.router.navigate(['/customer-search']);
  }

  //munkalap státusz magyar címkéjének lekérése
  getTicketStatusLabel(status: TicketStatus): string {
    return getTicketStatusLabel(status);
  }

  //jóváhagyási státusz magyar címkéjének lekérése
  getApprovalStatusLabel(status: ApprovalStatus): string {
    return getApprovalStatusLabel(status);
  }

  //ár formázása
  formatPrice(price: number): string {
    return `${price.toLocaleString('hu-HU')} Ft`;
  }

  //dátum formázása
  formatDate(date: Date | null): string {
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