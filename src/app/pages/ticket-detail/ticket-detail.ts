import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { ApprovalItem, ApprovalStatus, getApprovalStatusLabel } from '../../models/approval-item.model';
import { TechnicianOption } from '../../models/technician.model';
import { Ticket } from '../../models/ticket.model';
import { TicketStatus, TicketStatusOption, getNextTicketStatuses, getTicketStatusLabel } from '../../models/ticket-status.model';

import { ApprovalItemService } from '../../services/approval-item.service';
import { AuthService } from '../../services/auth.service';
import { NetworkService } from '../../services/network.service';
import { TechnicianService } from '../../services/technician.service';
import { TicketService } from '../../services/ticket.service';

import { TDocumentDefinitions } from 'pdfmake/interfaces';

@Component({
    selector: 'app-ticket-detail',
    imports: [ReactiveFormsModule],
    templateUrl: './ticket-detail.html',
    styleUrl: './ticket-detail.scss',
})
export class TicketDetail implements OnInit {
    private formBuilder = inject(FormBuilder);
    private router = inject(Router);
    private route = inject(ActivatedRoute);

    private ticketService = inject(TicketService);
    private approvalItemService = inject(ApprovalItemService);
    private technicianService = inject(TechnicianService);
    private authService = inject(AuthService);
    private networkService = inject(NetworkService);

    ticket: Ticket | null = null;
    ticketId = '';
    ticketDocumentId = '';
    updatedAt = '-';
    technicians: TechnicianOption[] = [];
    ticketStatuses: TicketStatusOption[] = [];
    approvalItems: ApprovalItem[] = [];

    formMessage = '';
    approvalMessage = '';
    assignmentMessage = '';
    addApprovalMessage = '';
    formMessageType: 'success' | 'warning' | 'error' = 'error';
    approvalMessageType: 'success' | 'warning' | 'error' = 'error';
    assignmentMessageType: 'success' | 'warning' | 'error' = 'error';
    addApprovalMessageType: 'success' | 'warning' | 'error' = 'error';

    isLoading = false;
    isSaving = false;
    isAssigning = false;
    isArchiving = false;
    isAddingApprovalItem = false;

    ticketForm = this.formBuilder.group({
        status: ['received' as TicketStatus, Validators.required],

        customerName: ['', Validators.required],
        customerEmail: ['', Validators.email],
        customerPhone: ['', Validators.required],

        deviceName: ['', Validators.required],
        deviceType: ['', Validators.required],
        model: [''],
        serialNumber: [''],
        brand: [''],

        problemDescription: ['', Validators.required],
        accessories: [''],
        note: [''],
    });

    assignmentForm = this.formBuilder.group({
        assignedTo: [''],
    });

    approvalItemForm = this.formBuilder.group({
        name: ['', Validators.required],
        price: ['', Validators.required],
    });

    get isOffline(): boolean {
        return this.networkService.isOffline();
    }

    get isAdmin(): boolean {
        return this.authService.isAdmin();
    }

    get isTechnician(): boolean {
        return this.authService.isTechnician();
    }

    //lezárt jóváhagyási tételek
    get closedApprovalItems(): ApprovalItem[] {
        return this.approvalItems.filter((item) => item.status === 'accepted' || item.status === 'rejected');
    }

    //folyamatban lévő jóváhagyási tételek
    get pendingApprovalItems(): ApprovalItem[] {
        return this.approvalItems.filter((item) => item.status === 'pending');
    }

    //kezelhetőek-e a jóváhagyási tételek
    get canManageApprovalItems(): boolean {
        return (this.isTechnician && this.networkService.isOnline()
            && (this.ticket?.status === 'inDiagnostics' || this.ticket?.status === 'underRepair'));
    }

    //elfogadott tételek összege
    get acceptedSum(): number {
        let sum = 0;

        for(const item of this.closedApprovalItems){
            if(item.status === 'accepted'){
                sum += item.price
            }
        }

        return sum;
    }

    //függőben lévő tételek összege
    get pendingSum(): number {
        let sum = 0;

        for(const item of this.pendingApprovalItems){
             sum += item.price
        }

        return sum;
    }

    //hozzáférési kód másolása
    async copyAccessCode(): Promise<void> {
        if (!this.ticket?.accessCode) {
            return;
        }

        try {
            await navigator.clipboard.writeText(this.ticket.accessCode);
        } catch (error) {
            console.error('Hozzáférési kód másolási hiba:', error);
        }
    }

    //munkalap lekérése
    async ngOnInit(): Promise<void> {
        this.ticketId = this.route.snapshot.paramMap.get('ticketId') ?? '';

        if (!this.ticketId) {
            this.formMessage = 'A munkalap azonosítója hiányzik.';
            return;
        }

        await this.loadPageData();
    }

    //munkalaphoz tartozó adatok betöltése
    async loadPageData(): Promise<void> {
        this.isLoading = true;
        this.ticket = null;
        this.formMessage = '';
        this.formMessageType = 'error';
        this.approvalMessage = '';
        this.addApprovalMessage = '';

        try {
            if (this.networkService.isOnline()) {
                this.technicians = await this.technicianService.getActiveTechnicianOptions();
            }

            const loadedTicket = await this.ticketService.getTicketByTicketId(this.ticketId);

            if (!loadedTicket) {
                this.formMessage = 'A munkalap nem található.';
                return;
            }

            this.ticket = loadedTicket;
            this.ticketDocumentId = loadedTicket.id;
            this.updatedAt = this.formatDate(loadedTicket.updatedAt);

            this.fillAssignmentForm(loadedTicket);
            this.fillTicketForm(loadedTicket);

            if (this.networkService.isOnline()) {
                this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);
            } else {
                this.approvalItems = [];
                this.approvalMessage = '';
            }

            this.setupRoleBasedFormState();

        } catch (error) {
            this.ticket = null;
            console.error('Munkalap betöltési hiba:', error);
            this.formMessage = 'Hiba történt a munkalap betöltése során.';

        } finally {
            this.isLoading = false;
        }
    }

    //munkalap mentése
    async saveTicket(): Promise<void> {
        this.formMessage = '';
        this.formMessageType = 'error';

        if (!this.isTechnician) {
            return;
        }

        if (this.ticketForm.invalid) {
            this.ticketForm.markAllAsTouched();

            if (this.ticketForm.get('customerEmail')?.hasError('email')) {
                this.formMessage = 'Nem megfelelő email formátum.';
                return;
            }

            this.formMessage = 'Kérem töltse ki a kötelező mezőket!';
            return;
        }

        if (!this.ticketDocumentId) {
            this.formMessage = 'A munkalap nem menthető.';
            return;
        }

        const formValue = this.ticketForm.getRawValue();
        this.isSaving = true;

        try {
            await this.ticketService.updateTicket(this.ticketDocumentId, {
                status: this.isOffline ? (this.ticket?.status ?? 'received') : formValue.status as TicketStatus,

                customerName: formValue.customerName ?? '',
                customerEmail: formValue.customerEmail ?? '',
                customerPhone: formValue.customerPhone ?? '',

                deviceName: formValue.deviceName ?? '',
                deviceType: formValue.deviceType ?? '',
                model: formValue.model ?? '',
                serialNumber: formValue.serialNumber ?? '',
                brand: formValue.brand ?? '',

                problemDescription: formValue.problemDescription ?? '',
                accessories: formValue.accessories ?? '',
                note: formValue.note ?? '',
            });

            const successMessage = this.networkService.isOffline()
                ? 'Módosítás helyileg mentve. Online állapotban szinkronizálódik.'
                : 'Munkalap adatai mentve.';

            await this.loadPageData();

            if (this.ticket) {
                this.formMessage = successMessage;
                this.formMessageType = this.networkService.isOffline() ? 'warning' : 'success';
            }

        } catch (error) {
            console.error('Munkalap mentési hiba:', error);
            this.formMessage = this.getSaveErrorMessage(error);

        } finally {
            this.isSaving = false;
        }
    }

    //hozzárendelt szerelő mentése
    async saveAssignedTechnician(): Promise<void> {
        this.assignmentMessage = '';
        this.assignmentMessageType = 'error';

        if (!this.isAdmin || this.isAssigning) {
            return;
        }

        if (this.networkService.isOffline()) {
            this.assignmentMessage = 'Hozzárendelés módosításához internetkapcsolat szükséges.';
            this.assignmentMessageType = 'warning';
            return;
        }

        const assignedTo = this.assignmentForm.value.assignedTo || null;
        this.isAssigning = true;

        try {
            await this.ticketService.assignTechnician(
                this.ticketDocumentId,
                assignedTo,
            );

            await this.loadPageData();

            if (this.ticket) {
                this.assignmentMessage = 'Hozzárendelés mentve.';
                this.assignmentMessageType = 'success';
            }

        } catch (error) {
            console.error('Hozzárendelési hiba:', error);
            this.assignmentMessage = 'Hiba történt a hozzárendelés mentése során.';

        } finally {
            this.isAssigning = false;
        }
    }

    //új tétel hozzáadása
    async addApprovalItem(): Promise<void> {
        this.addApprovalMessage = '';
        this.addApprovalMessageType = 'error';

        if (!this.isTechnician) {
            return;
        }

        if (this.networkService.isOffline()) {
            this.addApprovalMessage = 'Jóváhagyási tétel rögzítéséhez internetkapcsolat szükséges.';
            this.addApprovalMessageType = 'warning';
            return;
        }

        if (this.ticket?.status !== 'inDiagnostics' && this.ticket?.status !== 'underRepair') {
            this.addApprovalMessage = 'Jóváhagyási tétel csak diagnosztika vagy javítás alatt rögzíthető.';
            return;
        }

        if (this.approvalItemForm.invalid) {
            this.approvalItemForm.markAllAsTouched();
            this.addApprovalMessage = 'Adja meg a tétel nevét és árát!';
            return;
        }

        const price = Number(this.approvalItemForm.value.price);

        if (!price || price <= 0) {
            this.addApprovalMessage = 'Nem megfelelő ár.';
            return;
        }

        this.isAddingApprovalItem = true;

        try {
            await this.approvalItemService.addApprovalItem(
                this.ticketDocumentId,
                {
                    name: this.approvalItemForm.value.name?.trim() ?? '',
                    price,
                },
            );

            this.approvalMessage = 'Tétel hozzáadva.';
            this.approvalMessageType = 'success';
            this.approvalItemForm.reset();

            this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);

        } catch (error) {
            console.error('Tétel hozzáadási hiba:', error);
            this.addApprovalMessage = 'Hiba történt a tétel hozzáadása során.';
            this.addApprovalMessageType = 'error';
            
        } finally {
            this.isAddingApprovalItem = false;
        }
    }

    //tétel eltávolítása
    async removeApprovalItem(itemId: string): Promise<void> {
        this.approvalMessage = '';
        this.approvalMessageType = 'error';

        if (!this.isTechnician) {
            return;
        }

        if (this.networkService.isOffline()) {
            this.approvalMessage = 'Jóváhagyási tétel eltávolításához internetkapcsolat szükséges.';
            this.approvalMessageType = 'warning';
            return;
        }

        try {
            await this.approvalItemService.removeApprovalItem(this.ticketDocumentId, itemId);

            this.approvalMessage = 'Tétel eltávolítva.';
            this.approvalMessageType = 'success';

            this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);

        } catch (error) {
            console.error('Tétel eltávolítási hiba:', error);
            this.approvalMessage = 'Hiba történt a tétel eltávolítása során.';
            this.approvalMessageType = 'error';
        }
    }

    //munkalap archiválása
    async archiveTicket(): Promise<void> {
        if (!this.isAdmin || this.ticket?.status !== 'pickedUp' || this.ticket.archived || this.isArchiving) {
            return;
        }

        this.formMessage = '';
        this.formMessageType = 'error';

        if (this.networkService.isOffline()) {
            this.formMessage = 'Archiváláshoz internetkapcsolat szükséges.';
            this.formMessageType = 'warning';
            return;
        }

        if (!confirm(`Biztosan archiválja ezt a munkalapot? (${this.ticketId})`)) {
            return;
        }

        this.isArchiving = true;

        try {
            await this.ticketService.archiveTicket(this.ticketDocumentId);
            await this.router.navigate(['/app/dashboard']);

        } catch (error) {
            console.error('Archiválási hiba:', error);
            this.formMessage = 'Hiba történt az archiválás során.';

        } finally {
            this.isArchiving = false;
        }
    }

    //vissza a kezdőlapra
    goBack(): void {
        this.router.navigate(['/app/dashboard']);
    }

    //munkalap űrlapmező hibás állapotának ellenőrzése
    isTicketFieldInvalid(fieldName: string): boolean {
        const field = this.ticketForm.get(fieldName);

        return field && field.invalid && (field.dirty || field.touched) ? true : false;
    }

    //jóváhagyási tétel űrlapmező hibás állapotának ellenőrzése
    isApprovalFieldInvalid(fieldName: string): boolean {
        const field = this.approvalItemForm.get(fieldName);

        return field && field.invalid && (field.dirty || field.touched) ? true : false;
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

    //munkalap adatainak betöltése az űrlapba
    private fillTicketForm(ticket: Ticket): void {
        this.ticketForm.patchValue({
            status: ticket.status,

            customerName: ticket.customerName,
            customerEmail: ticket.customerEmail,
            customerPhone: ticket.customerPhone,

            deviceName: ticket.deviceName,
            deviceType: ticket.deviceType,
            model: ticket.model,
            serialNumber: ticket.serialNumber,
            brand: ticket.brand,

            problemDescription: ticket.problemDescription,
            accessories: ticket.accessories,
            note: ticket.note,
        });

        this.ticketStatuses = [
            {
                value: ticket.status,
                label: getTicketStatusLabel(ticket.status),
            },
            ...getNextTicketStatuses(ticket.status),
        ];
    }

    //hozzárendelt szerelő betöltése
    private fillAssignmentForm(ticket: Ticket): void {
        this.assignmentForm.patchValue({assignedTo: ticket.assignedTo ?? ''});

        if (ticket.assignedTo && !this.technicians.some((technician) => technician.id === ticket.assignedTo)) {
            this.technicians = [
                {
                    id: ticket.assignedTo,
                    name: this.isOffline ? 'Offline nem megjeleníthető' : 'A hozzárendelt szerelő inaktív',
                },
                ...this.technicians,
            ];
        }
    }

    //űrlapok engedélyezése szerepkör alapján
    private setupRoleBasedFormState(): void {
        if (this.isAdmin) {
            this.ticketForm.disable();
            this.approvalItemForm.disable();
            this.assignmentForm.enable();
            return;
        }

        this.ticketForm.enable();
        this.approvalItemForm.enable();
        this.assignmentForm.disable();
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

    //mentés közbeni hibaüzenetek
    private getSaveErrorMessage(error: unknown): string {
        if (error instanceof Error) {
            if (error.message === 'Nem engedélyezett állapotváltás.') {
                return 'Nem engedélyezett állapotváltás.';
            }

            if (error.message === 'Csak a saját munkalapjait módosíthatja.') {
                return 'Csak a saját munkalapjait módosíthatja.';
            }

            if (error.message === 'Állapotváltáshoz internetkapcsolat szükséges.' ||
                error.message === 'A munkalapnak még vannak szinkronizálatlan módosításai.' ||
                error.message === 'A szinkronizálás befejezéséig a munkalap nem módosítható.') {
                return error.message;
            }
        }

        return 'Hiba történt a munkalap mentése során.';
    }


    //munkalap letöltése PDF formátumban
    async downloadPdf(): Promise<void> {
        if (!this.ticket || this.isOffline || this.isLoading || this.isSaving || (!this.isAdmin && !this.isTechnician)) {
            return;
        }

        const ticket = this.ticket;

        this.formMessage = '';

        try {
            //PDF-könyvtár és betűtípusok betöltése
            const pdfMake = (await import('pdfmake/build/pdfmake')).default;
            const pdfFonts = (await import('pdfmake/build/vfs_fonts')).default;

            pdfMake.addVirtualFileSystem(pdfFonts);

            const technicianName = this.technicians.find(technician => technician.id === ticket.assignedTo)?.name ?? '-';

            this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);

            //PDF-dokumentum felépítése
            const document: TDocumentDefinitions = {
                pageSize: 'A4',
                pageMargins: 50,

                defaultStyle: {
                    fontSize: 12,
                    color: '#111827',
                },

                images: {
                    logo: new URL('/pdf_logo.png', window.location.origin).href,
                },

                content: [
                    //fejléc
                    {
                        columns: [
                            {
                                width: '*',
                                stack: [
                                    {
                                        text: 'DeviceCore',
                                        fontSize: 28,
                                        bold: true,
                                    },
                                    {
                                        text: 'Szerviz munkalap',
                                        fontSize: 16,
                                        color: '#59677a',
                                    },
                                ],
                            },
                            {
                                image: 'logo',
                                width: 60,
                                alignment: 'right',
                            },
                        ],
                    },

                    //munkalap alapadatai
                    { text: 'Alapadatok', style: 'sectionTitle' },

                    'Azonosító: ' + ticket.ticketId,
                    'Állapot: ' + this.getTicketStatusLabel(ticket.status),
                    'Hozzárendelt szerelő: ' + technicianName,
                    'Létrehozva: ' + this.formatDate(ticket.createdAt),
                    'Módosítva: ' + this.formatDate(ticket.updatedAt),

                    {
                        columns: [
                            {
                                stack: [
                                    { text: 'Ügyféladatok', style: 'sectionTitle' },

                                    'Név: ' + ticket.customerName,
                                    'Email: ' + (ticket.customerEmail || '-'),
                                    'Telefonszám: ' + ticket.customerPhone,
                                ],
                            },
                            {
                                stack: [
                                    { text: 'Eszközadatok', style: 'sectionTitle' },

                                    'Megnevezés: ' + ticket.deviceName,
                                    'Típus: ' + ticket.deviceType,
                                    'Márka: ' + (ticket.brand || '-'),
                                    'Modell: ' + (ticket.model || '-'),
                                    'Sorozatszám: ' + (ticket.serialNumber || '-'),
                                ],
                            },
                        ],
                        columnGap: 10,
                    },

                    { text: 'Hiba és szervizinformációk', style: 'sectionTitle' },

                    'Hibaleírás: ' + ticket.problemDescription,
                    'Tartozékok: ' + (ticket.accessories || '-'),
                    'Megjegyzés: ' + (ticket.note || '-'),

                    { text: 'Jóváhagyási tételek', style: 'sectionTitle' },

                    {
                        layout: 'lightHorizontalLines',
                        table: {
                            headerRows: 1,
                            widths: ['*', 'auto', 'auto'],
                            body: [
                                [
                                    { text: 'Megnevezés', bold: true },
                                    { text: 'Ár', bold: true },
                                    { text: 'Állapot', bold: true },
                                ],
                                ...this.closedApprovalItems.map(item => [
                                    item.name,
                                    this.formatPrice(item.price),
                                    this.getApprovalStatusLabel(item.status),
                                ]),
                            ],
                        },
                    },

                    {
                        text: 'Elfogadott tételek összege: ' +
                            this.formatPrice(this.acceptedSum),
                        bold: true,
                        margin: [0, 8, 0, 0],
                    },

                    { text: 'A feltüntetett összeg nem minden esetben egyezik meg a javítás végleges költségével.', style: 'information' },

                    { text: 'Online munkalapkövetés', style: 'sectionTitle' },
                    { text: 'Hozzáférési kód: ' + ticket.accessCode, bold: true },
                    { text: 'A javítás állapota az ügyféloldali felületen követhető nyomon.', style: 'information'},

                    {
                        text: 'A dokumentum nem minősül számlának.',
                        style: 'information',
                        margin: [0, 50, 0, 0],
                    },
                    { text: 'Készült: ' + this.formatDate(new Date()), style: 'information' },
                ],

                //stílusok
                styles: {
                    sectionTitle: {
                        fontSize: 16,
                        bold: true,
                        decoration: 'underline',
                        margin: [0, 15, 0, 3],
                    },
                    information: {
                        fontSize: 10,
                        italics: true,
                        color: '#59677a',
                        margin: [0, 3, 0, 0],
                    },
                },
            };

            //PDF letöltése
            await pdfMake.createPdf(document).download('DeviceCore_' + ticket.ticketId + '.pdf');

        } catch (error) {
            console.error('PDF-generálási hiba:', error);
            this.formMessage = 'Nem sikerült elkészíteni a PDF-dokumentumot.';
            this.formMessageType = 'error';
        }
    }
}
