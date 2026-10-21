import { SetMetadata } from '@nestjs/common';
import {
  PermissionAction,
  ResourceType,
} from '../../modules/permissions/entities/permission.entity';

export const PERMISSIONS_KEY = 'permissions';

export interface RequiredPermission {
  action: PermissionAction;
  resource: ResourceType;
}

export const RequirePermissions = (...permissions: RequiredPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const CanCreate = (resource: ResourceType): RequiredPermission => ({
  action: PermissionAction.CREATE,
  resource,
});

export const CanRead = (resource: ResourceType): RequiredPermission => ({
  action: PermissionAction.READ,
  resource,
});

export const CanUpdate = (resource: ResourceType): RequiredPermission => ({
  action: PermissionAction.UPDATE,
  resource,
});

export const CanDelete = (resource: ResourceType): RequiredPermission => ({
  action: PermissionAction.DELETE,
  resource,
});
export const CanImport = (resource: ResourceType): RequiredPermission => ({
  action: PermissionAction.IMPORT,
  resource,
});
export const CanExport = (resource: ResourceType): RequiredPermission => ({
  action: PermissionAction.EXPORT,
  resource,
});
