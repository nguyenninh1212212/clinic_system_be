import { Notification } from 'src/modules/notifications/entities/notification.entity';

import {
  Check,
  Column,
  Entity,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Permission } from '../../permissions/entities/permission.entity';
import { Position } from '../../positions/entities/position.entity';
import { UserRole } from './../../../core/enums/commom.enum';
import { UserProvider } from './user-provider.entity';

@Entity('users')
@Check("role::text IN ('ADMIN', 'SUPER_ADMIN', 'MANAGER', 'STAFF')")
export class User extends BaseEntity {
  @Column({ name: 'auth_version', type: 'int', default: 0 }) authVersion: number;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column({ type: 'varchar', nullable: true, unique: true })
  username: string | null;

  @Column({ nullable: true, select: false })
  password?: string;

  @Column({ name: 'avatar', nullable: true })
  avatar: string;

  @Column({ name: 'full_name' })
  fullName: string;

  @Column({ name: 'phone', unique: true, nullable: true })
  phone: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.STAFF })
  role: UserRole;

  @Column({ name: 'department_id', nullable: true })
  departmentId: number;

  /** FK tới bảng positions */
  @Column({ name: 'position_id', nullable: true })
  positionId: number;

  /** Vị trí công việc */
  @ManyToOne(() => Position, (position: Position) => position.users, {
    nullable: true,
    eager: false,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'position_id' })
  position: Position;

  @ManyToMany(() => Permission, (permission) => permission.users, {
    eager: false,
  })
  @JoinTable({
    name: 'user_permissions',
    joinColumn: { name: 'user_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'permission_id', referencedColumnName: 'id' },
  })
  permissions: Permission[];

  @OneToMany(() => Notification, (notification) => notification.user, {
    eager: false,
  })
  notifications: Notification[];

  @OneToMany(() => UserProvider, (provider) => provider.user, {
    cascade: true,
  })
  providers: UserProvider[];
}
