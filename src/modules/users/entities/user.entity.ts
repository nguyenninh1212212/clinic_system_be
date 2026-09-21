import { Notification } from 'src/modules/notifications/entities/notification.entity';

import {
  Column,
  Entity,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';

import { Permission } from '../../permissions/entities/permission.entity';
import { Position } from '../../positions/entities/position.entity';
import { UserRole } from './../../../core/enums/commom.enum';


import { UserProvider } from './user-provider.entity';

@Entity('users')
export class User extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column({ nullable: true })
  password?: string;

  @Column({ name: 'avatar', nullable: true })
  avatar: string;

  @Column({ name: 'full_name' })
  fullName: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @Column({ name: 'department_id', nullable: true })
  departmentId: number;


  @Column({ name: 'position_id', nullable: true })
  positionId: number;

  @ManyToOne(() => Position, (position) => position.users, {
    eager: false,
    nullable: true,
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
