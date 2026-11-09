import { UserRole } from '../enums/commom.enum';

export enum AccountType {
  STAFF = 'STAFF',
  PATIENT = 'PATIENT',
  USER = 'USER',
  DOCTOR = UserRole.DOCTOR,
}

export const STAFF_ROLES = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.MANAGER,
  UserRole.STAFF,
  UserRole.DOCTOR,
] as const;

export interface AccountActor {
  id: string;
  sub: string;
  accountType: AccountType;
  role: UserRole;
  sessionId: string;
  email: string;
  phone?: string;
  fullName: string;
  position?: { positionCode: string } | null;
  department?: { departmentCode: string } | null;
  tokenUse: 'ACCESS';
}
