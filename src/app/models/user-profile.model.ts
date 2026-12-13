export type UserRole = 'admin' | 'technician';

export interface UserProfile {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    active: boolean;
    createdAt: Date | null;
    updatedAt: Date | null;
}
