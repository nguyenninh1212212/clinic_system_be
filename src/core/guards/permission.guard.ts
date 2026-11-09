import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionService } from '../../modules/permissions/permission.service';
import {
  PermissionAction,
  ResourceType,
} from '../../modules/permissions/entities/permission.entity';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { AccountType } from '../identity/account-type';
import { UserRole } from '../enums/commom.enum';
import { Request } from 'express';

export interface RequiredPermission {
  action: PermissionAction;
  resource: ResourceType;
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private permissionService: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<
      RequiredPermission[]
    >(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredPermissions) {
      return true;
    }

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

    for (const permission of requiredPermissions) {
      const hasPermission = await this.permissionService.checkUserPermission(
        user.id,
        permission.action,
        permission.resource,
      );

      if (!hasPermission) {
        throw new ForbiddenException(
          'Bạn không có quyền thao tác trên tài nguyên này',
        );
      }
    }

    return true;
  }
}
