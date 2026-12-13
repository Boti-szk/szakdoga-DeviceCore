import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {FirebaseError } from 'firebase/app';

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
    formMessageType: 'success' | 'warning' | 'error' = 'error';
    listMessageType: 'success' | 'warning' | 'error' = 'error';

    isCreating = false;
    isLoading = false;
    showPassword = false;
    
    //jelszó láthatóságának váltása
    togglePasswordVisibility(): void {
        this.showPassword = !this.showPassword;
    }

    technicianFilter: 'active' | 'inactive' = 'active';
    technicians: UserProfile[] = [];

    technicianForm = this.formBuilder.group({
        name: ['', Validators.required],
        email: ['', [Validators.required, Validators.email]],
        password: ['', [Validators.required, Validators.minLength(6)]],
    });

    //oldal betöltése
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
                this.listMessageType = 'warning';
            }
        } catch (error) {
            console.error('Szerelők betöltési hiba:', error);
            this.listMessage = 'Hiba történt a szerelők betöltése során.';
            this.listMessageType = 'error';
        } finally {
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
                this.formMessageType = 'error';
                return;
            }

            if (this.technicianForm.get('password')?.hasError('minlength')) {
                this.formMessage = 'A jelszó legalább 6 karakter legyen.';
                this.formMessageType = 'error';
                return;
            }

            this.formMessage = 'Kérem töltse ki a kötelező mezőket!';
            this.formMessageType = 'error';
            return;
        }

        if (!navigator.onLine) {
            this.formMessage = 'Szerelő létrehozásához internetkapcsolat szükséges.';
            this.formMessageType = 'warning';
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
            this.formMessageType = 'success';
            this.technicianForm.reset();

            await this.loadTechnicians();
        } catch (error) {
            console.error('Szerelő létrehozási hiba:', error);
            this.formMessage = this.getCreateTechnicianErrorMessage(error);
            this.formMessageType = 'error';
        } finally {
            this.isCreating = false;
        }
    }

    //szerelő inaktiválása
    async inactivateTechnician(technicianId: string): Promise<void> {
        if (!navigator.onLine) {
            this.listMessage = 'A szerelő inaktiválásához internetkapcsolat szükséges.';
            this.listMessageType = 'warning';
            return;
        }

        try {
            await this.technicianService.inactivateTechnician(technicianId);
            await this.loadTechnicians();

            if (!this.listMessage) {
                this.listMessage = 'Szerelő sikeresen inaktiválva.';
                this.listMessageType = 'success';
            }

        } catch (error) {
            console.error('Szerelő inaktiválási hiba:', error);
            this.listMessage = 'Hiba történt az inaktiválás során.';
            this.listMessageType = 'error';
        }
    }

    //szerelő aktiválása
    async activateTechnician(technicianId: string): Promise<void> {
        if (!navigator.onLine) {
            this.listMessage = 'A szerelő aktiválásához internetkapcsolat szükséges.';
            this.listMessageType = 'warning';
            return;
        }

        try {
            await this.technicianService.activateTechnician(technicianId);
            await this.loadTechnicians();
            if (!this.listMessage) {
                this.listMessage = 'Szerelő sikeresen aktiválva.';
                this.listMessageType = 'success';
            }
        } catch (error) {
            console.error('Szerelő aktiválási hiba:', error);
            this.listMessage = 'Hiba történt az aktiválás során.';
            this.listMessageType = 'error';
        }
    }

    //szerelők szűrésének beállítása
    setTechnicianFilter(filter: 'active' | 'inactive'): void {
        this.technicianFilter = filter;
    }

    //szerelők szűrése
    get filteredTechnicians(): UserProfile[] {
        return this.technicians.filter((technician) => {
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
    isInvalid(inputName: string): boolean {
        const field = this.technicianForm.get(inputName);

        return field && field.invalid && (field.dirty || field.touched) ? true : false;
    }

    //szerelő létrehozási hibaüzenet meghatározása
    private getCreateTechnicianErrorMessage(error: unknown): string {
        if (error instanceof FirebaseError) {
            switch (error.code) {
                case 'auth/email-already-in-use':
                    return 'Ezzel az email címmel már létezik felhasználó.';

                case 'auth/invalid-email':
                    return 'Nem megfelelő email formátum.';

                case 'auth/weak-password':
                    return 'A megadott jelszó túl gyenge.';

                default:
                    return 'Hiba történt a szerelő létrehozása során.';
            }
        }

        if (error instanceof Error) {
            return error.message;
        }

        return 'Hiba történt a szerelő létrehozása során.';
    }
}
