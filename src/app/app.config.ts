import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideZoneChangeDetection, isDevMode } from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';

import { initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { getAuth, provideAuth } from '@angular/fire/auth';
import { getFirestore, provideFirestore } from '@angular/fire/firestore';

import { provideServiceWorker } from '@angular/service-worker';

//firebase konfiguráció
const firebaseConfig = {
    apiKey: 'AIzaSyAVDNK1KYghkM7h23VnAubZ-68Ce2K1mSA',
    authDomain: 'device-core.firebaseapp.com',
    projectId: 'device-core',
    storageBucket: 'device-core.firebasestorage.app',
    messagingSenderId: '252514427837',
    appId: '1:252514427837:web:edcbaec6fb9ed2338228d4',
};

const app = initializeApp(firebaseConfig);

//alkalmazás konfiguráció
export const appConfig: ApplicationConfig = {
    providers: [
        //angular konfiguráció
        provideBrowserGlobalErrorListeners(),
        provideZoneChangeDetection({ eventCoalescing: true }),
        provideRouter(routes),

        //firebase konfiguráció
        provideFirebaseApp(() => app),
        provideAuth(() => getAuth(app)),
        provideFirestore(() => getFirestore(app)),

        //service worker konfiguráció
        provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            registrationStrategy: 'registerWhenStable:30000',
        }),
    ],
};
