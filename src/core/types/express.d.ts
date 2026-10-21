import { AccountActor } from '../identity/account-type';
declare module 'express' {
  interface Request {
    user?: AccountActor;
    currentUserId?: string;
    currentPatientAccountId?: string;
  }
}
