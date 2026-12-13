import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { TicketService } from '../../services/ticket.service';

@Component({
    selector: 'app-customer-search',
    imports: [ReactiveFormsModule, RouterLink],
    templateUrl: './customer-search.html',
    styleUrl: './customer-search.scss',
})
export class CustomerSearch {
    private formBuilder = inject(FormBuilder);
    private router = inject(Router);
    private ticketService = inject(TicketService);

    formMessage = '';
    isLoading = false;
    showAccessCode = false;

    //hozzáférési kód mező láthatóságának váltása
    toggleAccessCodeVisibility(): void {
        this.showAccessCode = !this.showAccessCode;
    }

    searchForm = this.formBuilder.group({
        accessCode: ['', Validators.required],
    });

    //munkalap keresése hozzáférési kód alapján
    async searchTicket(): Promise<void> {
        this.formMessage = '';

        if (this.searchForm.invalid) {
            this.searchForm.markAllAsTouched();
            this.formMessage = 'Adja meg a munkalap hozzáférési kódját!';
            return;
        }

        if (!navigator.onLine) {
            this.formMessage = 'A munkalap kereséséhez internetkapcsolat szükséges.';
            return;
        }

        const accessCode = this.searchForm.value.accessCode?.trim();

        if (!accessCode) {
            this.formMessage = 'Adja meg a munkalap hozzáférési kódját!';
            return;
        }

        if (accessCode.length !== 20) {
            this.formMessage = 'A hozzáférési kódnak pontosan 20 karakter hosszúnak kell lennie.';
            return;
        }

        this.isLoading = true;

        try {
            const ticket = await this.ticketService.getTicketByAccessCode(accessCode);

            if (!ticket || ticket.archived) {
                this.formMessage = 'Nem található ilyen azonosítójú aktív munkalap.';
                return;
            }

            await this.router.navigate(['/customer-ticket', ticket.ticketId], { state: { accessCode: accessCode } });
        } catch (error) {
            console.error('Ügyféloldali munkalap keresési hiba:', error);
            this.formMessage = 'Hiba történt a munkalap keresése során.';
        } finally {
            this.isLoading = false;
        }
    }

    //űrlapmező ellenőrzése
    isInvalid(inputName: string): boolean {
        const field = this.searchForm.get(inputName);

        return field && field.invalid && (field.dirty || field.touched) ? true : false;
    }
}
