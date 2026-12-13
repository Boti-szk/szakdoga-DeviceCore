import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { ApprovalItem, ApprovalStatus, getApprovalStatusLabel } from '../../models/approval-item.model';
import { Ticket } from '../../models/ticket.model';
import { TicketStatus, getTicketStatusLabel } from '../../models/ticket-status.model';

import { TicketService } from '../../services/ticket.service';
import { ApprovalItemService } from '../../services/approval-item.service';

@Component({
    selector: 'app-customer-ticket-detail',
    imports: [],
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

    ticketDocumentId = '';
    ticketId = '';
    accessCode = '';

    approvalMessage = '';
    pageMessage = '';
    approvalMessageType: 'success' | 'warning' | 'error' = 'error';
    pageMessageType: 'warning' | 'error' = 'error';

    isLoading = false;
    isResponding = false;
    
    //függőben lévő jóváhagyási tételek
    get pendingApprovalItems(): ApprovalItem[] {
        return this.approvalItems.filter((item) => item.status === 'pending');
    }

    //lezárt jóváhagyási tételek
    get closedApprovalItems(): ApprovalItem[] {
        return this.approvalItems.filter((item) => item.status === 'accepted' || item.status === 'rejected');
    }

    //elfogadott tételek összege
    get acceptedSum(): number {
        let sum = 0;

        for(const item of this.approvalItems){
            if(item.status === 'accepted'){
                sum += item.price
            }
        }

        return sum;
    }

    //függőben lévő tételek összege
    get pendingSum(): number {
        let sum = 0;

        for(const item of this.approvalItems){
            if(item.status === 'pending'){
                sum += item.price
            }
        }

        return sum;
    }

    //ügyféloldali válaszadás ellenőrzése
    get canRespondToApprovalItems(): boolean {
        return this.ticket?.status === 'inDiagnostics' || this.ticket?.status === 'underRepair';
    }

    //oldal betöltésekor a munkalapadatok lekérése
    async ngOnInit(): Promise<void> {
        this.ticketId = this.route.snapshot.paramMap.get('ticketId') ?? '';
        this.accessCode = history.state?.accessCode ?? '';

        if (!this.ticketId || !this.accessCode) {
            this.pageMessage = 'A munkalap nem érhető el.';
            this.pageMessageType = 'error';
            return;
        }

        await this.loadTicket();
    }

    //ügyféloldali munkalapadatok betöltése
    private async loadTicket(): Promise<void> {
        this.ticket = null;
        this.ticketDocumentId = '';
        this.approvalItems = [];

        this.pageMessage = '';
        this.pageMessageType = 'error';
        this.approvalMessage = '';

        if (!navigator.onLine) {
            this.pageMessage = 'A munkalap megtekintéséhez internetkapcsolat szükséges.';
            this.pageMessageType = 'warning';
            return;
        }

        this.isLoading = true;

        try {
            const loadedTicket = await this.ticketService.getTicketByAccessCode(this.accessCode);

            if (!loadedTicket || loadedTicket.archived || loadedTicket.ticketId !== this.ticketId) {
                this.pageMessage = 'A munkalap nem található.';
                this.pageMessageType = 'warning';
                return;
            }

            this.approvalItems = await this.approvalItemService.getApprovalItems(loadedTicket.id);

            this.ticket = loadedTicket;
            this.ticketDocumentId = loadedTicket.id;
        } catch (error) {
            console.error('Ügyféloldali munkalap betöltési hiba:', error);
            this.pageMessage = 'Hiba történt a munkalap betöltése során.';
            this.pageMessageType = 'error';
        } finally {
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
        if (this.isResponding) {
            return;
        }

        this.approvalMessage = '';
        this.approvalMessageType = 'error';

        if (!this.ticketDocumentId) {
            this.approvalMessage = 'A művelet nem hajtható végre.';
            return;
        }

        if (!navigator.onLine) {
            this.approvalMessage = 'A jóváhagyáshoz internetkapcsolat szükséges.';
            this.approvalMessageType = 'warning';
            return;
        }

        this.isResponding = true;

        try {
            if (response === 'accepted') {
                await this.approvalItemService.acceptApprovalItem(this.ticketDocumentId, itemId);
                this.approvalMessage = 'A tétel elfogadása rögzítve.';
            } else {
                await this.approvalItemService.rejectApprovalItem(this.ticketDocumentId, itemId);
                this.approvalMessage = 'A tétel elutasítása rögzítve.';
            }

            this.approvalMessageType = 'success';

        } catch (error) {
            console.error('Ügyféloldali jóváhagyási hiba:', error);
            this.approvalMessage = 'Hiba történt a válasz rögzítése során.';
            this.approvalMessageType = 'error';

        } finally {
            try {
                this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);
            
            } catch (error) {
                console.error('Tételek frissítési hibája:', error);

                this.approvalMessage += ' A tételek frissítése sikertelen, töltse újra az oldalt!';
                if (this.approvalMessageType === 'success'){
                    this.approvalMessageType = 'warning';
                }
            }

            this.isResponding = false;
        }
    }

    //visszalépés a keresőoldalra
    BackToSearch(): void {
        this.router.navigate(['/customer-search']);
    }

    //munkalap állapotának megnevezése
    getTicketStatusLabel(status: TicketStatus): string {
        return getTicketStatusLabel(status);
    }

    //jóváhagyási tétel állapotának megnevezése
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
