import { Entity, Column, PrimaryGeneratedColumn, ManyToMany, JoinTable } from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { User } from '../../users/entities/user.entity';

export enum PermissionAction {
  CREATE = 'CREATE',
  READ = 'READ',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  IMPORT = 'IMPORT',
  EXPORT = 'EXPORT',
}

export enum ResourceType {
  WAREHOUSE = 'WAREHOUSE',
  QC = 'QC',
  TIMESHEET = 'TIMESHEET',
  PRODUCTION = 'PRODUCTION',
  DOCUMENT = 'DOCUMENT',
}

@Entity('permissions')
export class Permission extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'permission_code', unique: true })
  permissionCode: string; // Mã quyền (VD: USER_CREATE, INVOICE_APPROVE)

  @Column({ name: 'permission_name' })
  permissionName: string; // Tên quyền

  @Column({ nullable: true })
  description: string;

  @Column({ type: 'enum', enum: PermissionAction })
  action: PermissionAction;

  @Column({ type: 'enum', enum: ResourceType })
  resource: ResourceType;

  @ManyToMany(() => User, (user) => user.permissions)
  users: User[];
}
