export type ApprovalStatus = 'pending' | 'accepted' | 'rejected' | 'removed';

export interface ApprovalItem {
    id: string;
    name: string;
    price: number;
    status: ApprovalStatus;
    createdAt: Date | null;
    updatedAt: Date | null;
}

export interface CreateApprovalItemInput {
    name: string;
    price: number;
}

export interface ApprovalStatusOption {
    value: ApprovalStatus;
    label: string;
}

export const approvalStatusOptions: ApprovalStatusOption[] = [
    { value: 'pending', label: 'Függőben' },
    { value: 'accepted', label: 'Elfogadva' },
    { value: 'rejected', label: 'Elutasítva' },
    { value: 'removed', label: 'Eltávolítva' },
];

//A státuszok átalakítása állapot címkékké
export function getApprovalStatusLabel(status: ApprovalStatus): string {
    const statusOption = approvalStatusOptions.find((item) => item.value === status);

    return statusOption?.label ?? 'Ismeretlen állapot';
}
