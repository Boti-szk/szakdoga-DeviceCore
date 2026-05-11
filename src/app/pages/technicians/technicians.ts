import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { UserProfile } from '../../models/user-profile.model';
import { TechnicianService } from '../../services/technician.service';

@Component({
  selector: 'app-technicians',
  imports: [ReactiveFormsModule],
  templateUrl: './technicians.html',
  styleUrl: './technicians.scss',
})

export class Technicians implements OnInit {
  private formBuilder = inject(FormBuilder);
  private technicianService = inject(TechnicianService);

  formMessage = '';
  listMessage = '';

  isCreating = false;
  isLoading = false;

  technicianFilter: 'active' | 'inactive' = 'active';
  technicians: UserProfile[] = [];

  technicianForm = this.formBuilder.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  async ngOnInit(): Promise<void> {
    await this.loadTechnicians();
  }

  //szerelők listájának lekérése
  async loadTechnicians(): Promise<void> {
    this.isLoading = true;
    this.listMessage = '';

    try {
      this.technicians = await this.technicianService.getTechnicians();

      if (this.technicians.length === 0) {
        this.listMessage = 'Jelenleg nincs rögzített szerelő.';
      }
    }
    catch (error) {
      console.error('Szerelők betöltési hiba:', error);
      this.listMessage = 'Hiba történt a szerelők betöltése során.';
    }
    finally {
      this.isLoading = false;
    }
  }

  //új szerelő létrehozása
  async createTechnician(): Promise<void> {
    this.formMessage = '';

    if (this.technicianForm.invalid) {
      this.technicianForm.markAllAsTouched();

      if (this.technicianForm.get('email')?.hasError('email')) {
        this.formMessage = 'Nem megfelelő email formátum.';
        return;
      }

      if (this.technicianForm.get('password')?.hasError('minlength')) {
        this.formMessage = 'A jelszó legalább 6 karakter legyen.';
        return;
      }

      this.formMessage = 'Kérem töltse ki a kötelező mezőket!';
      return;
    }

    if (!navigator.onLine) {
      this.formMessage = 'Szerelő létrehozásához internetkapcsolat szükséges.';
      return;
    }

    this.isCreating = true;

    try {
      await this.technicianService.createTechnician({
        name: this.technicianForm.value.name?.trim() ?? '',
        email: this.technicianForm.value.email?.trim() ?? '',
        password: this.technicianForm.value.password ?? '',
      });

      this.formMessage = 'Szerelő sikeresen létrehozva.';
      this.technicianForm.reset();

      await this.loadTechnicians();
    }
    catch (error) {
      console.error('Szerelő létrehozási hiba:', error);
      this.formMessage = this.getCreateTechnicianErrorMessage(error);
    }
    finally {
      this.isCreating = false;
    }
  }

  //szerelő inaktiválása
  async deactivateTechnician(technicianId: string): Promise<void> {
    if (!navigator.onLine) {
      this.listMessage = 'A szerelő inaktiválásához internetkapcsolat szükséges.';
      return;
    }

    try {
      await this.technicianService.deactivateTechnician(technicianId);
      this.listMessage = 'Szerelő sikeresen inaktiválva.';
      await this.loadTechnicians();
    }
    catch (error) {
      console.error('Szerelő inaktiválási hiba:', error);
      this.listMessage = 'Hiba történt az inaktiválás során.';
    }
  }

  //szerelő aktiválása
  async activateTechnician(technicianId: string): Promise<void> {
    if (!navigator.onLine) {
      this.listMessage = 'A szerelő aktiválásához internetkapcsolat szükséges.';
      return;
    }

    try {
      await this.technicianService.activateTechnician(technicianId);
      this.listMessage = 'Szerelő sikeresen aktiválva.';
      await this.loadTechnicians();
    }
    catch (error) {
      console.error('Szerelő aktiválási hiba:', error);
      this.listMessage = 'Hiba történt az aktiválás során.';
    }
  }

  //szerelők szűrésének beállítása
  setTechnicianFilter(filter: 'active' | 'inactive'): void {
    this.technicianFilter = filter;
  }

  //szerelők szűrése
  get filteredTechnicians(): UserProfile[] {
    return this.technicians.filter(technician => {
      if (this.technicianFilter === 'active') {
        return technician.active;
      }

      return !technician.active;
    });
  }

  //üzenetek üres lista esetében
  get emptyListMessage(): string {
    if (this.technicianFilter === 'active') {
      return 'Nincs aktív szerelő.';
    }

    return 'Nincs inaktív szerelő.';
  }

  //űrlapmezők ellenőrzése
  isInvalid(fieldName: string): boolean {
    const field = this.technicianForm.get(fieldName);

    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  //szerelő létrehozási hibaüzenet meghatározása
  private getCreateTechnicianErrorMessage(error: unknown): string {
    const errorCode = this.getFirebaseErrorCode(error);

    if (errorCode === 'auth/email-already-in-use') {
      return 'Ezzel az email címmel már létezik felhasználó.';
    }

    if (errorCode === 'auth/invalid-email') {
      return 'Nem megfelelő email formátum.';
    }

    if (errorCode === 'auth/weak-password') {
      return 'A megadott jelszó túl gyenge.';
    }

    return 'Hiba történt a szerelő létrehozása során.';
  }

  //firebase hiba kiolvasása
  private getFirebaseErrorCode(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code: unknown }).code === 'string') {
      return (error as { code: string }).code;
    }

    return '';
  }
}