import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../enums/commom.enum';
import { Request } from 'express';
import { JwtPayloadDto } from 'src/modules/auth/dto/jwt.dto';
import { AccountType } from '../identity/account-type';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<Omit<Request, 'user'> & { user?: JwtPayloadDto }>();
    const user = request.user;
    return (
      !!user &&
      user.accountType === AccountType.STAFF &&
      (roles as readonly string[]).includes(user.role)
    );
  }
}
