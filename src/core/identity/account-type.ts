import { UserRole } from '../enums/commom.enum';

export enum AccountType {
  STAFF = 'STAFF',
  PATIENT = 'PATIENT',
  USER = 'USER',
}

export const STAFF_ROLES = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.MANAGER,
  UserRole.STAFF,
] as const;

export interface AccountActor {
  id: string;
  sub: string;
  accountType: AccountType;
  role: UserRole;
  staffCategory?: import('../enums/commom.enum').StaffCategory;
  sessionId: string;
  email: string;
  phone?: string;
  fullName: string;
  position?: { positionCode: string } | null;
  department?: { departmentCode: string } | null;
  tokenUse: 'ACCESS';
}
