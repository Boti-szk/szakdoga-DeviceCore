import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
    private router = inject(Router);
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

    get currentUserName(): string {
        return this.currentUserProfile?.name ?? '';
    }

    //felhasználói profil és internetkapcsolat figyelése
    ngOnInit(): void {
        this.userProfileSubscription = this.authService.currentUserProfile$.subscribe(
            (userProfile) => {
                this.currentUserProfile = userProfile;

                if (!userProfile) {
                    void this.router.navigate(['/login']);
                }
            },
        );

        this.networkSubscription = this.networkService.isOnline$.subscribe(async (online) => {
            this.isOnline = online;

            const userProfile = await this.authService.loadUserProfile();

            if (this.isOnline !== online) {
                return;
            }

            if (!userProfile) {
                await this.authService.logout();
                return;
            }

            if (online && userProfile.role === 'technician') {
                await this.syncOfflineTickets();
            }
        });
    }

    //leiratkozás
    ngOnDestroy(): void {
        this.userProfileSubscription?.unsubscribe();
        this.networkSubscription?.unsubscribe();
    }

    //mobil menü nyitása/zárása
    toggleMobileMenu(): void {
        this.isMobileMenuOpen = !this.isMobileMenuOpen;
    }
    closeMobileMenu(): void {
        this.isMobileMenuOpen = false;
    }

    //kijelentkezés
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
            const result = await this.ticketService.syncUnsyncedTickets();
            
            if (result.synced > 0) {
                this.syncMessage = 'Szinkronizált munkalapok: ' + result.synced + '. ';
            }

            if (result.discarded > 0) {
                this.syncMessage += 'Elvetett helyi módosítások: ' + result.discarded + '. ';
            }

            if (result.failed > 0) {
                this.syncMessage += 'Sikertelen szinkronizációk: ' + result.failed + '.';
            }

            if (this.syncMessage) {
                const waitingTime = result.failed > 0 || result.discarded > 0 ? 10000 : 5000;

                setTimeout(() => { this.syncMessage = '' }, waitingTime);
            }

        } catch (error) {
            console.error('Offline szinkronizálási hiba:', error);
            this.syncMessage = 'Nem sikerült minden offline módosítást szinkronizálni.';

            setTimeout(() => { this.syncMessage = '' }, 10000);

        } finally {
            this.isSyncing = false;
        }
    }
}
