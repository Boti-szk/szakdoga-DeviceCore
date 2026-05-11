import { Injectable, inject } from '@angular/core';
import { Firestore, collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from '@angular/fire/firestore';

import { ApprovalItem, ApprovalStatus, CreateApprovalItemInput } from '../models/approval-item.model';
import { UserProfile } from '../models/user-profile.model';
import { AuthService } from './auth.service';
import { TicketService } from './ticket.service';

@Injectable({
    providedIn: 'root',
})
export class ApprovalItemService {
    private firestore = inject(Firestore);
    private authService = inject(AuthService);
    private ticketService = inject(TicketService);

    //jóváhagyási tételek lekérése munkalaphoz
    async getApprovalItems(ticketDocumentId: string): Promise<ApprovalItem[]> {
        const approvalItemsCollectionReference = collection(this.firestore, 'tickets', ticketDocumentId, 'approvalItems');
        const approvalItemsSnapshot = await getDocs(approvalItemsCollectionReference);

        return approvalItemsSnapshot.docs
        .map(approvalItemDocument => this.convertApprovalItemDocument(approvalItemDocument.id, approvalItemDocument.data()))
        .filter(item => item.status !== 'removed')
        .sort((firstItem, secondItem) => this.compareByCreatedAtAscending(firstItem, secondItem));
    }

    //jóváhagyási tétel létrehozása
    async addApprovalItem(ticketDocumentId: string, input: CreateApprovalItemInput): Promise<ApprovalItem> {
        await this.validateTechnicianCanManageTicket(ticketDocumentId);

        const ticket = await this.ticketService.getTicketByDocumentId(ticketDocumentId);

        if (!ticket) {
            throw new Error('A munkalap nem található.');
        }

        if (ticket.status !== 'inDiagnostics' && ticket.status !== 'underRepair') {
            throw new Error('Jóváhagyási tétel csak diagnosztika vagy javítás alatt rögzíthető.');
        }

        if (!input.name.trim()) {
            throw new Error('A tétel megnevezése kötelező.');
        }

        if (!input.price || input.price <= 0) {
            throw new Error('A tétel ára nem megfelelő.');
        }

        const approvalItemDocumentReference = doc(collection(this.firestore, 'tickets', ticketDocumentId, 'approvalItems'));

        const newApprovalItemData = {
            id: approvalItemDocumentReference.id,
            name: input.name.trim(),
            price: input.price,
            status: 'pending' as ApprovalStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        };

        await setDoc(approvalItemDocumentReference, newApprovalItemData);

        return {
            ...newApprovalItemData,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
    }

    //jóváhagyási tétel eltávolítása (változó állítással, adatb törlés nincs)
    async removeApprovalItem(ticketDocumentId: string, approvalItemId: string): Promise<void> {
        await this.validateTechnicianCanManageTicket(ticketDocumentId);

        const approvalItem = await this.getApprovalItemById(ticketDocumentId, approvalItemId);
        const ticket = await this.ticketService.getTicketByDocumentId(ticketDocumentId);

        if (!ticket) {
            throw new Error('A munkalap nem található.');
        }

        if (ticket.status !== 'inDiagnostics' && ticket.status !== 'underRepair') {
            throw new Error('Jóváhagyási tétel csak diagnosztika vagy javítás alatt rögzíthető.');
        }

        if (!approvalItem) {
            throw new Error('A jóváhagyási tétel nem található.');
        }

        if (approvalItem.status !== 'pending') {
            throw new Error('Csak függőben lévő tétel távolítható el.');
        }

        await this.updateApprovalItemStatus(ticketDocumentId, approvalItemId, 'removed');
    }

    //jóváhagyási tétel elfogadása
    async acceptApprovalItem(ticketDocumentId: string, approvalItemId: string): Promise<void> {
        await this.validateCustomerCanRespond(ticketDocumentId, approvalItemId);
        await this.updateApprovalItemStatus(ticketDocumentId, approvalItemId, 'accepted');
    }

    //jóváhagyási tétel elutasítása
    async rejectApprovalItem(ticketDocumentId: string, approvalItemId: string): Promise<void> {
        await this.validateCustomerCanRespond(ticketDocumentId, approvalItemId);
        await this.updateApprovalItemStatus(ticketDocumentId, approvalItemId, 'rejected');
    }

    //jóváhagyási tétel lekérése ID alapján
    async getApprovalItemById(ticketDocumentId: string, approvalItemId: string): Promise<ApprovalItem | null> {
        const approvalItemDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId, 'approvalItems', approvalItemId);
        const approvalItemDocumentSnapshot = await getDoc(approvalItemDocumentReference);

        if (!approvalItemDocumentSnapshot.exists()) {
            return null;
        }

        return this.convertApprovalItemDocument( approvalItemDocumentSnapshot.id, approvalItemDocumentSnapshot.data() );
    }

    //jóváhagyási tétel státusz módosítás
    private async updateApprovalItemStatus( ticketDocumentId: string, approvalItemId: string, status: ApprovalStatus ): Promise<void> {
        const approvalItemDocumentReference = doc(this.firestore, 'tickets', ticketDocumentId, 'approvalItems', approvalItemId);

        await updateDoc(approvalItemDocumentReference, {
            status,
            updatedAt: serverTimestamp(),
        });
    }

    //ellenőrzés, hogy a szerelő kezelheti-e a munkalapot és a tételeket
    private async validateTechnicianCanManageTicket(ticketDocumentId: string): Promise<void> {
        const currentUserProfile = this.getCurrentUserProfileOrThrow();

        if (currentUserProfile.role !== 'technician') {
            throw new Error('Jóváhagyási tételt csak szerelő kezelhet.');
        }

        const ticket = await this.ticketService.getTicketByDocumentId(ticketDocumentId);

        if (!ticket) {
            throw new Error('A munkalap nem található.');
        }

        if (ticket.archived) {
            throw new Error('Archivált munkalaphoz nem kezelhető jóváhagyási tétel.');
        }

        if (ticket.assignedTo !== currentUserProfile.id) {
            throw new Error('Csak a hozzád rendelt munkalapon kezelhetsz jóváhagyási tételeket.');
        }
    }

    //ellenőrzés, hogy az ügyfél visszajelezhet-e a jóváhagyási tételre
    private async validateCustomerCanRespond(ticketDocumentId: string, approvalItemId: string): Promise<void> {
        const ticket = await this.ticketService.getTicketByDocumentId(ticketDocumentId);

        if (!ticket) {
            throw new Error('A munkalap nem található.');
        }

        if (ticket.archived) {
            throw new Error('Archivált munkalaphoz nem adható jóváhagyás.');
        }

        const approvalItem = await this.getApprovalItemById(ticketDocumentId, approvalItemId);

        if (!approvalItem) {
            throw new Error('A jóváhagyási tétel nem található.');
        }

        if (approvalItem.status !== 'pending') {
            throw new Error('Erre a tételre már érkezett válasz.');
        }
    }

    //bejelentkezett profil állapotának lekérése
    private getCurrentUserProfileOrThrow(): UserProfile {
        const currentUserProfile = this.authService.getCurrentUserProfileSnapshot();

        if (!currentUserProfile) {
            throw new Error('A művelethez bejelentkezés szükséges.');
        }

        if (!currentUserProfile.active) {
            throw new Error('Az aktuális felhasználói fiók inaktív.');
        }

        return currentUserProfile;
    }

    //dokumentum adatainak konvertálása ApprovalItem típusra
    private convertApprovalItemDocument(documentId: string, data: any): ApprovalItem {
        return {
            id: documentId,
            name: data['name'] ?? '',
            price: data['price'] ?? 0,
            status: data['status'] ?? 'pending',
            createdAt: this.convertToDate(data['createdAt']),
            updatedAt: this.convertToDate(data['updatedAt']),
        };
    }

    //dátum formázása
    private convertToDate(value: unknown): Date | null {
        if (!value) {
            return null;
        }

        if (value instanceof Date) {
            return value;
        }

        if ( typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function' ) {
            return (value as { toDate: () => Date }).toDate();
        }

        return null;
    }

    //tételek rendezése
    private compareByCreatedAtAscending(firstItem: ApprovalItem, secondItem: ApprovalItem): number {
        const firstTime = firstItem.createdAt?.getTime() ?? 0;
        const secondTime = secondItem.createdAt?.getTime() ?? 0;

        return firstTime - secondTime;
    }
}
