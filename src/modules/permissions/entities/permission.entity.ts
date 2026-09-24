import { PermissionAction, ResourceType } from "src/core/enums/commom.enum";
import { User } from "src/modules/users/entities/user.entity";
import { BaseEntity } from "../../base/base.entity";
import { Entity, PrimaryGeneratedColumn, Column, ManyToMany } from "typeorm";

export { PermissionAction, ResourceType } from "src/core/enums/commom.enum";

@Entity('permissions')
export class Permission extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'permission_code', unique: true })
  permissionCode: string; 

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
