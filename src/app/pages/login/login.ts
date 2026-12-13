import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { AuthService } from '../../services/auth.service';

@Component({
    selector: 'app-login',
    imports: [ReactiveFormsModule, RouterLink],
    templateUrl: './login.html',
    styleUrl: './login.scss',
})
export class Login {
    private formBuilder = inject(FormBuilder);
    private router = inject(Router);
    private authService = inject(AuthService);

    formMessage = '';
    isLoading = false;
    showPassword = false;

    //jelszó láthatóságának váltása
    togglePasswordVisibility(): void {
        this.showPassword = !this.showPassword;
    }

    //űrlap létrehozása
    loginForm = this.formBuilder.group({
        email: ['', [Validators.required, Validators.email]],
        password: ['', Validators.required],
    });

    //bejelentkezés
    async login(): Promise<void> {
        this.formMessage = '';

        if (this.loginForm.invalid) {
            this.loginForm.markAllAsTouched();

            if (this.loginForm.get('email')?.hasError('email')) {
                this.formMessage = 'Nem megfelelő email formátum.';
                return;
            }

            this.formMessage = 'Adja meg az email címet és a jelszót!';
            return;
        }

        if (!navigator.onLine) {
            this.formMessage = 'A bejelentkezéshez internetkapcsolat szükséges.';
            return;
        }

        const email = this.loginForm.value.email?.trim() ?? '';
        const password = this.loginForm.value.password ?? '';

        this.isLoading = true;

        try {
            await this.authService.login(email, password);
            await this.router.navigate(['/app/dashboard']);
        } catch (error) {
            console.error('Bejelentkezési hiba:', error);
            this.formMessage = this.getLoginErrorMessage(error);
        } finally {
            this.isLoading = false;
        }
    }

    //űrlapmező ellenőrzése
    isInvalid(inputName: string): boolean {
        const input = this.loginForm.get(inputName);

        return input && input.invalid && (input.dirty || input.touched) ? true : false;
    }

    //bejelentkezési hibaüzenet
    private getLoginErrorMessage(error: unknown): string {
        if (typeof error === 'object' && error !== null && 'code' in error) {
            switch (error.code) {
                case 'auth/invalid-credential':
                case 'auth/user-not-found':
                case 'auth/wrong-password':
                    return 'Hibás email cím vagy jelszó.';

                case 'auth/network-request-failed':
                case 'unavailable':
                    return 'Hálózati hiba történt.';

                case 'auth/user-disabled':
                    return 'Ez a felhasználói fiók inaktív.';

                default:
                    return 'Hiba történt a bejelentkezés során.';
            }
        }

        if (error instanceof Error) {
            return error.message;
        }

        return 'Hiba történt a bejelentkezés során.';
    }
}
