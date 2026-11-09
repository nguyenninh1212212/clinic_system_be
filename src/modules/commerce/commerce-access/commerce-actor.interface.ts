import { AccountType } from 'src/core/identity/account-type';
import { UserRole } from 'src/core/enums/commom.enum';
export interface CommerceActor {
  id: string;
  role: UserRole;
  accountType: AccountType;
}
