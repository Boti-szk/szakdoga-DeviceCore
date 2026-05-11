import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { ApprovalItem, ApprovalStatus, getApprovalStatusLabel } from '../../models/approval-item.model';
import { TechnicianOption } from '../../models/technician-option.model';
import { Ticket } from '../../models/ticket.model';
import { TicketStatus, TicketStatusOption, getNextTicketStatuses, getTicketStatusLabel } from '../../models/ticket-status.model';
import { ApprovalItemService } from '../../services/approval-item.service';
import { AuthService } from '../../services/auth.service';
import { NetworkService } from '../../services/network.service';
import { TechnicianService } from '../../services/technician.service';
import { TicketService } from '../../services/ticket.service';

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

  isLoading = false;
  isSaving = false;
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

  get isAdmin(): boolean {
    return this.authService.isAdmin();
  }

  get isTechnician(): boolean {
    return this.authService.isTechnician();
  }

  get closedApprovalItems(): ApprovalItem[] {
    return this.approvalItems.filter(item => item.status === 'accepted' || item.status === 'rejected');
  }

  get pendingApprovalItems(): ApprovalItem[] {
    return this.approvalItems.filter(item => item.status === 'pending');
  }

  get canManageApprovalItems(): boolean {
    return this.isTechnician &&
      this.networkService.isOnline() &&
      (this.ticket?.status === 'inDiagnostics' || this.ticket?.status === 'underRepair');
  }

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
    this.formMessage = '';
    this.approvalMessage = '';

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
      }
      else {
        this.approvalItems = [];
        this.approvalMessage = 'Offline módban a jóváhagyási tételek kezelése nem érhető el.';
      }

      this.setupRoleBasedFormState();
    }
    catch (error) {
      console.error('Munkalap betöltési hiba:', error);
      this.formMessage = 'Hiba történt a munkalap betöltése során.';
    }
    finally {
      this.isLoading = false;
    }
  }

  //munkalap adatainak mentése
  async saveTicket(): Promise<void> {
    this.formMessage = '';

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
        status: formValue.status as TicketStatus,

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
      this.formMessage = successMessage;
    }
    catch (error) {
      console.error('Munkalap mentési hiba:', error);
      this.formMessage = this.getSimpleErrorMessage(error);
    }
    finally {
      this.isSaving = false;
    }
  }

  //hozzárendelt szerelő mentése
  async saveAssignedTechnician(): Promise<void> {
    this.assignmentMessage = '';

    if (!this.isAdmin) {
      return;
    }

    if (this.networkService.isOffline()) {
      this.assignmentMessage = 'Hozzárendelés módosításához internetkapcsolat szükséges.';
      return;
    }

    const assignedTo = this.assignmentForm.value.assignedTo || null;

    try {
      await this.ticketService.assignTechnician(this.ticketDocumentId, assignedTo);
      this.assignmentMessage = 'Hozzárendelés mentve.';
      await this.loadPageData();
    }
    catch (error) {
      console.error('Hozzárendelési hiba:', error);
      this.assignmentMessage = 'Hiba történt a hozzárendelés mentése során.';
    }
  }

  //új tétel hozzáadása
  async addApprovalItem(): Promise<void> {
    this.approvalMessage = '';

    if (!this.isTechnician) {
      return;
    }

    if (this.networkService.isOffline()) {
      this.approvalMessage = 'Jóváhagyási tétel rögzítéséhez internetkapcsolat szükséges.';
      return;
    }

    if (this.ticket?.status !== 'inDiagnostics' && this.ticket?.status !== 'underRepair') {
      this.approvalMessage = 'Jóváhagyási tétel csak diagnosztika vagy javítás alatt rögzíthető.';
      return;
    }

    if (this.approvalItemForm.invalid) {
      this.approvalItemForm.markAllAsTouched();
      this.approvalMessage = 'Add meg a tétel nevét és árát!';
      return;
    }

    const price = Number(this.approvalItemForm.value.price);

    if (!price || price <= 0) {
      this.approvalMessage = 'Nem megfelelő ár.';
      return;
    }

    this.isAddingApprovalItem = true;

    try {
      await this.approvalItemService.addApprovalItem(this.ticketDocumentId, {
        name: this.approvalItemForm.value.name?.trim() ?? '',
        price,
      });

      this.approvalMessage = 'Tétel hozzáadva.';
      this.approvalItemForm.reset();

      this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);
    }
    catch (error) {
      console.error('Tétel hozzáadási hiba:', error);
      this.approvalMessage = 'Hiba történt a tétel hozzáadása során.';
    }
    finally {
      this.isAddingApprovalItem = false;
    }
  }

  //tétel eltávolítása
  async removeApprovalItem(itemId: string): Promise<void> {
    this.approvalMessage = '';

    if (!this.isTechnician) {
      return;
    }

    if (this.networkService.isOffline()) {
      this.approvalMessage = 'Jóváhagyási tétel eltávolításához internetkapcsolat szükséges.';
      return;
    }

    try {
      await this.approvalItemService.removeApprovalItem(this.ticketDocumentId, itemId);
      this.approvalMessage = 'Tétel eltávolítva.';

      this.approvalItems = await this.approvalItemService.getApprovalItems(this.ticketDocumentId);
    }
    catch (error) {
      console.error('Tétel eltávolítási hiba:', error);
      this.approvalMessage = 'Hiba történt a tétel eltávolítása során.';
    }
  }

  //visszalépés a munkalapok listájára
  goBack(): void {
    this.router.navigate(['/app/dashboard']);
  }

  //munkalap űrlapmező hibás állapotának ellenőrzése
  isTicketFieldInvalid(fieldName: string): boolean {
    const field = this.ticketForm.get(fieldName);

    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  //tétel űrlapmező hibás állapotának ellenőrzése
  isApprovalFieldInvalid(fieldName: string): boolean {
    const field = this.approvalItemForm.get(fieldName);

    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  //jóváhagyási tétel státusz címkéjének lekérése
  getApprovalStatusLabel(status: ApprovalStatus): string {
    return getApprovalStatusLabel(status);
  }

  //ár formázása
  formatPrice(price: number): string {
    return `${price.toLocaleString('hu-HU')} Ft`;
  }

  //munkalap adatainak betöltése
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
    this.assignmentForm.patchValue({
      assignedTo: ticket.assignedTo ?? '',
    });

    if (ticket.assignedTo && !this.technicians.some(technician => technician.id === ticket.assignedTo)) {
      this.technicians = [
        {
          id: ticket.assignedTo,
          name: 'Korábban hozzárendelt szerelő',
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

  //hibaüzenetek
  private getSimpleErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      if (error.message === 'Nem engedélyezett állapotváltás.') {
        return 'Nem engedélyezett állapotváltás.';
      }

      if (error.message === 'Csak a hozzád rendelt munkalapot módosíthatod.') {
        return 'Csak a hozzád rendelt munkalapot módosíthatod.';
      }
    }

    return 'Hiba történt a munkalap mentése során.';
  }
}