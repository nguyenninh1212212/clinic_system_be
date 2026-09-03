import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../enums/commom.enum';

export const Roles = (...roles: UserRole[]) => SetMetadata('roles', roles);
