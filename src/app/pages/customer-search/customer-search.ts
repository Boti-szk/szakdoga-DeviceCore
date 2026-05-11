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

  searchForm = this.formBuilder.group({
    ticketId: ['', Validators.required],
  });

  //munkalap keresése ticket ID alapján
  async searchTicket(): Promise<void> {
    this.formMessage = '';

    if (this.searchForm.invalid) {
      this.searchForm.markAllAsTouched();
      this.formMessage = 'Kérem add meg a munkalap azonosítóját!';
      return;
    }

    if (!navigator.onLine) {
      this.formMessage = 'A munkalap kereséséhez internetkapcsolat szükséges.';
      return;
    }

    const ticketId = this.searchForm.value.ticketId?.trim();

    if (!ticketId) {
      this.formMessage = 'Kérem add meg a munkalap azonosítóját!';
      return;
    }

    this.isLoading = true;

    try {
      const ticket = await this.ticketService.getTicketByTicketId(ticketId);

      if (!ticket || ticket.archived) {
        this.formMessage = 'Nem található ilyen azonosítójú aktív munkalap.';
        return;
      }

      await this.router.navigate(['/customer-ticket', ticket.ticketId]);
    }
    catch (error) {
      console.error('Ügyféloldali munkalap keresési hiba:', error);
      this.formMessage = 'Hiba történt a munkalap keresése során.';
    }
    finally {
      this.isLoading = false;
    }
  }

  //űrlapmező ellenőrzése
  isInvalid(fieldName: string): boolean {
    const field = this.searchForm.get(fieldName);

    return !!(field && field.invalid && (field.dirty || field.touched));
  }
}
