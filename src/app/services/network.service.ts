import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({
    providedIn: 'root',
})
export class NetworkService {
    private isOnlineSubject = new BehaviorSubject<boolean>(navigator.onLine);
    readonly isOnline$ = this.isOnlineSubject.asObservable();

    //internetkapcsolat állapotának figyelése
    constructor() {
        window.addEventListener('online', () => {
            this.isOnlineSubject.next(true);
        });

        window.addEventListener('offline', () => {
            this.isOnlineSubject.next(false);
        });
    }

    isOnline(): boolean {
        return this.isOnlineSubject.value;
    }

    isOffline(): boolean {
        return !this.isOnlineSubject.value;
    }
}
