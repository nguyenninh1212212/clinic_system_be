import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DEPARTMENT_KEY } from '../decorators/department.decorator';
import { UserRole } from '../enums/commom.enum';

@Injectable()
export class DepartmentGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);

    if (user.role === UserRole.ADMIN) {
      if (requiredRoles && requiredRoles.includes(UserRole.SUPER_ADMIN)) {
        throw new ForbiddenException('ADMIN không có quyền truy cập API này');
      }
      return true;
    }

    if (user.role === UserRole.STAFF || user.role === UserRole.MANAGER) {
      if (!user.department) {
        throw new ForbiddenException('User does not belong to any department');
      }
    }

    const departmentRequirement = this.reflector.getAllAndOverride<string | string[]>(DEPARTMENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!departmentRequirement) {
      return true;
    }

    switch (departmentRequirement) {
      case 'OWN_DEPARTMENT':
        return this.checkBelongDepartment(user);

      case 'FROM_PARAM':
        const paramDepartmentCode = request.params.departmentCode;
        return this.checkDepartmentCodeAccess(user, paramDepartmentCode);

      default:
        if (Array.isArray(departmentRequirement)) {
          return departmentRequirement.some((dept) => this.checkDepartmentCodeAccess(user, dept, false));
        }
        return this.checkDepartmentCodeAccess(user, departmentRequirement);
    }
  }

  private checkBelongDepartment(user: any): boolean {
    if (!user.department) {
      throw new ForbiddenException('User does not belong to any department');
    }
    return true;
  }

  private checkDepartmentCodeAccess(user: any, requiredDepartmentCode: string, throwError: boolean = true): boolean {
    if (!user.department) {
      if (throwError) {
        throw new ForbiddenException('User does not belong to any department');
      }
      return false;
    }
    if (user.department.departmentCode !== requiredDepartmentCode) {
      if (throwError) {
        throw new ForbiddenException(
          `Access denied: You can only access department (${user.department.departmentCode})`,
        );
      }
      return false;
    }

    return true;
  }
}
