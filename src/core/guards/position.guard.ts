import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountType } from '../identity/account-type';
import { UserRole } from '../enums/commom.enum';
import { POSITION_KEY } from '../decorators/position.decorator';
import { Request } from 'express';

@Injectable()
export class PositionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user;
    if (!user || user.accountType !== AccountType.STAFF) {
      throw new ForbiddenException('Người dùng chưa được xác thực');
    }
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      'roles',
      [context.getHandler(), context.getClass()],
    );
    if (user.role === UserRole.ADMIN) {
      if (requiredRoles && requiredRoles.includes(UserRole.SUPER_ADMIN)) {
        throw new ForbiddenException('ADMIN không có quyền truy cập API này');
      }
      return true;
    }

    if (user.role === UserRole.STAFF || user.role === UserRole.MANAGER) {
      const requiredPositions = this.reflector.getAllAndOverride<
        string | string[]
      >(POSITION_KEY, [context.getHandler(), context.getClass()]);
      if (!requiredPositions) {
        return true;
      }
      if (!user.position) {
        throw new ForbiddenException('Người dùng không có vị trí nào được gán');
      }
      const positions = Array.isArray(requiredPositions)
        ? requiredPositions
        : [requiredPositions];

      const userPositionCode = user.position.positionCode;
      const userPositionParts = userPositionCode.split('_');
      const hasPermission = positions.some((position) => {
        if (position.includes('_')) {
          return userPositionCode === position;
        }
        return userPositionParts.includes(position);
      });
      if (!hasPermission) {
        throw new ForbiddenException(
          'Vị trí người dùng không có quyền truy cập tài nguyên này',
        );
      }
      return hasPermission;
    }

    throw new ForbiddenException('Bạn không có quyền truy cập tài nguyên này');
  }
}
