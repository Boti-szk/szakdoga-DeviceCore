import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';

import { UserProfile } from '../../models/user-profile.model';
import { AuthService } from '../../services/auth.service';
import { NetworkService } from '../../services/network.service';
import { TicketService } from '../../services/ticket.service';

@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
})

export class MainLayout implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private networkService = inject(NetworkService);
  private ticketService = inject(TicketService);

  private userProfileSubscription?: Subscription;
  private networkSubscription?: Subscription;

  isMobileMenuOpen = false;
  currentUserProfile: UserProfile | null = null;
  isOnline = true;
  syncMessage = '';
  isSyncing = false;

  get isAdmin(): boolean {
    return this.currentUserProfile?.role === 'admin';
  }

  get isTechnician(): boolean {
    return this.currentUserProfile?.role === 'technician';
  }

  get currentUserDisplayName(): string {
    return this.currentUserProfile?.name ?? '';
  }

  ngOnInit(): void {
    this.userProfileSubscription = this.authService.currentUserProfile$.subscribe(userProfile => {
      this.currentUserProfile = userProfile;
    });

    this.networkSubscription = this.networkService.isOnline$.subscribe(online => {
      this.isOnline = online;

      if (online) {
        this.syncOfflineTickets();
      }
    });
  }

  ngOnDestroy(): void {
    this.userProfileSubscription?.unsubscribe();
    this.networkSubscription?.unsubscribe();
  }

  toggleMobileMenu(): void {
    this.isMobileMenuOpen = !this.isMobileMenuOpen;
  }

  closeMobileMenu(): void {
    this.isMobileMenuOpen = false;
  }

  async logout(): Promise<void> {
    this.closeMobileMenu();
    await this.authService.logout();
  }

  //offline módosítások szinkronizálása
  private async syncOfflineTickets(): Promise<void> {
    if (this.isSyncing) {
      return;
    }

    this.isSyncing = true;
    this.syncMessage = '';

    try {
      await this.ticketService.syncUnsyncedTickets();
      this.syncMessage = 'Offline módosítások szinkronizálva.';

      setTimeout(() => {
        this.syncMessage = '';
      }, 4000);
    }
    catch (error) {
      console.error('Offline szinkronizálási hiba:', error);
      this.syncMessage = 'Nem sikerült minden offline módosítást szinkronizálni.';
    }
    finally {
      this.isSyncing = false;
    }
  }
}