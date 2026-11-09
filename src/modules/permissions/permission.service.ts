import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { UserRole } from '../../core/enums/commom.enum';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { CreatePermissionDto, PermissionQueryDto } from './dto/permission.dto';
import {
  Permission,
  PermissionAction,
  ResourceType,
} from './entities/permission.entity';

@Injectable()
export class PermissionService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    private readonly userService: UsersService,
  ) {}

  async checkUserPermission(
    userId: string,
    action: PermissionAction,
    resource: ResourceType,
  ): Promise<boolean> {
    const user = await this.userService.getUserWithPermissions(userId);
    if (!user) {
      return false;
    }

    if (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.ADMIN) {
      return true;
    }
    const userPermissions = this.getUserAllPermissions(user);
    const hasPermission = userPermissions.some((permission) => {
      return (
        permission.action === action &&
        permission.resource === resource &&
        permission.isActive
      );
    });

    return hasPermission;
  }

  async findAllForTransferComponent(query: PermissionQueryDto = {}) {
    const permissions = await this.permissionRepository.find({
      where: query.search
        ? [
            {
              ...(query.resource && { resource: query.resource }),
              ...(query.action && { action: query.action }),
              permissionCode: ILike(`%${query.search}%`),
            },
            {
              ...(query.resource && { resource: query.resource }),
              ...(query.action && { action: query.action }),
              permissionName: ILike(`%${query.search}%`),
            },
            {
              ...(query.resource && { resource: query.resource }),
              ...(query.action && { action: query.action }),
              description: ILike(`%${query.search}%`),
            },
          ]
        : {
            ...(query.resource && { resource: query.resource }),
            ...(query.action && { action: query.action }),
          },
      select: {
        id: true,
        permissionCode: true,
        permissionName: true,
        description: true,
        action: true,
        resource: true,
      },
    });
    const groupedPermissions: Record<string, Permission[]> = {};

    permissions.forEach((permission) => {
      const resource = permission.resource;
      if (!groupedPermissions[resource]) {
        groupedPermissions[resource] = [];
      }
      groupedPermissions[resource].push(permission);
    });

    const transferData = Object.keys(groupedPermissions).map((resource) => {
      const resourcePermissions = groupedPermissions[resource];
      const resourceDisplayName = this.getResourceDisplayName(resource);

      return {
        key: resource,
        title: resourceDisplayName,
        children: resourcePermissions.map((permission) => ({
          key: permission.id.toString(),
          title: permission.permissionName,
          description: permission.description,
          action: permission.action,
          resource: permission.resource,
          permissionCode: permission.permissionCode,
        })),
      };
    });

    return transferData;
  }

  private getResourceDisplayName(resource: string): string {
    const resourceNames: Record<string, string> = {
      WAREHOUSE: 'Quản lý kho',
      QC: 'Quản lý kiểm soát chất lượng',
      TIMESHEET: 'Quản lý lịch công tác',
      DOCUMENT: 'Quản lý tài liệu',
    };

    return resourceNames[resource] || resource;
  }

  private async getUserWithPermissions(userId: string): Promise<User | null> {
    return this.userService.getUserWithPermissions(userId);
  }

  private getUserAllPermissions(user: User) {
    const permissions: Permission[] = [];
    if (user.permissions) {
      permissions.push(...user.permissions);
    }

    return permissions;
  }
  async getUserPermissions(userId: string): Promise<Permission[]> {
    const user = await this.getUserWithPermissions(userId);
    if (!user) {
      return [];
    }
    return this.getUserAllPermissions(user);
  }
  async createPermission(body: CreatePermissionDto) {
    const permission = this.permissionRepository.create({
      permissionCode: body.permissionCode,
      permissionName: body.permissionName,
      description: body.description,
      action: body.action,
      resource: body.resource,
    });
    const res = await this.permissionRepository.save(permission);
    return {
      key: res.resource,
      title: this.getResourceDisplayName(res.resource),
      children: {
        key: res.id,
        title: res.permissionName,
        description: res.description,
        action: res.action,
        resource: res.resource,
        permissionCode: res.permissionCode,
      },
    };
  }
  async updatePermission(id: number, body: CreatePermissionDto) {
    const permission = await this.permissionRepository.findOne({
      where: { id },
    });
    if (!permission) {
      throw new Error('Không tìm thấy quyền');
    }
    permission.permissionCode = body.permissionCode;
    permission.permissionName = body.permissionName;
    permission.description = body.description || '';
    permission.action = body.action;
    permission.resource = body.resource;
    const res = await this.permissionRepository.save(permission);
    return {
      key: res.resource,
      title: this.getResourceDisplayName(res.resource),
      children: {
        key: res.id.toString(),
        title: res.permissionName,
        description: res.description,
        action: res.action,
        resource: res.resource,
        permissionCode: res.permissionCode,
      },
    };
  }
  async deletePermission(id: number) {
    const permission = await this.permissionRepository.findOne({
      where: { id },
    });
    if (!permission) {
      throw new Error('Không tìm thấy quyền');
    }
    await this.permissionRepository.remove(permission);
    return { message: 'Xóa quyền thành công' };
  }
}
