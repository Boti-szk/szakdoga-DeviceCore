import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { CreateTicketInput } from '../../models/ticket.model';
import { NetworkService } from '../../services/network.service';
import { TicketService } from '../../services/ticket.service';

@Component({
    selector: 'app-ticket-create',
    imports: [ReactiveFormsModule],
    templateUrl: './ticket-create.html',
    styleUrl: './ticket-create.scss',
})
export class TicketCreate {
    private formBuilder = inject(FormBuilder);
    private router = inject(Router);
    private ticketService = inject(TicketService);
    private networkService = inject(NetworkService);

    formMessage = '';
    isLoading = false;

    ticketForm = this.formBuilder.group({
        customerName: ['', Validators.required],
        customerEmail: ['',  Validators.email],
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

    //új munkalap létrehozása
    async createTicket(): Promise<void> {
        this.formMessage = '';

        if (this.ticketForm.invalid) {
            this.ticketForm.markAllAsTouched();

            if (this.ticketForm.get('customerEmail')?.hasError('email')) {
                this.formMessage = 'Nem megfelelő email formátum.';
                return;
            }

            this.formMessage = 'Kérem töltse ki a kötelező mezőket!';
            return;
        }

        const input: CreateTicketInput = {
            customerName: this.ticketForm.value.customerName?.trim() ?? '',
            customerEmail: this.ticketForm.value.customerEmail?.trim() ?? '',
            customerPhone: this.ticketForm.value.customerPhone?.trim() ?? '',

            deviceName: this.ticketForm.value.deviceName?.trim() ?? '',
            deviceType: this.ticketForm.value.deviceType?.trim() ?? '',
            model: this.ticketForm.value.model?.trim() ?? '',
            serialNumber: this.ticketForm.value.serialNumber?.trim() ?? '',
            brand: this.ticketForm.value.brand?.trim() ?? '',

            problemDescription: this.ticketForm.value.problemDescription?.trim() ?? '',
            accessories: this.ticketForm.value.accessories?.trim() ?? '',
            note: this.ticketForm.value.note?.trim() ?? '',
        };

        if (!input.customerName || !input.customerPhone || !input.deviceName || !input.deviceType || !input.problemDescription) {
            this.formMessage = 'Kérem töltse ki a kötelező mezőket!';
            return;
        }

        this.isLoading = true;

        try {
            const createdTicket = await this.ticketService.createTicket(input);

            if (this.networkService.isOffline()) {
                this.formMessage = 'Munkalap helyileg mentve. Online állapotban szinkronizálódik.';

                await new Promise<void>((finishWait) => setTimeout(finishWait, 3000));
            }

            await this.router.navigate(['/app/tickets', createdTicket.ticketId]);

        } catch (error) {
            console.error('Munkalap létrehozási hiba:', error);
            this.formMessage = 'Hiba történt a munkalap létrehozása során.';
        } finally {
            this.isLoading = false;
        }
    }

    //űrlapmezők érvényességének ellenőrzése
    isInvalid(fieldName: string): boolean {
        const field = this.ticketForm.get(fieldName);

        return field && field.invalid && (field.dirty || field.touched) ? true : false;
    }

    //visszalépés a kezdőoldalra
    goBack(): void {
        this.router.navigate(['/app/dashboard']);
    }
}
