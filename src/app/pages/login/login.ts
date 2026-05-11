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

  loginForm = this.formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  async login(): Promise<void> {
    this.formMessage = '';

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();

      if (this.loginForm.get('email')?.hasError('email')) {
        this.formMessage = 'Nem megfelelő email formátum.';
        return;
      }

      this.formMessage = 'Kérem add meg az email címet és a jelszót!';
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
    }
    catch (error) {
      console.error('Bejelentkezési hiba:', error);
      this.formMessage = this.getLoginErrorMessage(error);
    }
    finally {
      this.isLoading = false;
    }
  }

  //űrlapmező ellenőrzése
  isInvalid(fieldName: string): boolean {
    const field = this.loginForm.get(fieldName);

    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  //bejelentkezési hibaüzenet meghatározása
  private getLoginErrorMessage(error: unknown): string {
    const errorMessage = this.getErrorMessage(error);

    if (errorMessage === 'Ez a felhasználói fiók inaktív.') {
      return 'Ez a felhasználói fiók inaktív.';
    }

    if (errorMessage === 'Ehhez a felhasználóhoz nem tartozik profil.') {
      return 'Hiba történt a bejelentkezés során.';
    }

    return 'Hibás email cím vagy jelszó.';
  }

  //hibaüzenet kiolvasása
  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return '';
  }
}
