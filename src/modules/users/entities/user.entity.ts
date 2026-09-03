import { PartNumber } from 'src/modules/inventory/part_number/entities/part_number.entity';
import { PartNumberExport } from 'src/modules/inventory/part_number_export/entities/part_number_export.entity';
import { Notification } from 'src/modules/notifications/entities/notification.entity';
import { QcRequest } from 'src/modules/quality-control/qc_requests/entities/qc_requests.entity';
import { Member } from 'src/modules/timesheets/entities/member_task.entity';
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
import { Department } from '../../departments/entities/department.entity';
import { Permission } from '../../permissions/entities/permission.entity';
import { Position } from '../../positions/entities/position.entity';
import { UserRole } from './../../../core/enums/commom.enum';
import { Employee } from 'src/modules/hrm/employee/entities/employee.entity';

@Entity('users')
export class User extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column()
  password: string;

  @Column({ name: 'avatar', nullable: true })
  avatar: string;

  @Column({ name: 'full_name' })
  fullName: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @Column({ name: 'department_id', nullable: true })
  departmentId: number;

  @ManyToOne(() => Department, (dept) => dept.users, { nullable: true })
  @JoinColumn({ name: 'department_id' })
  department: Department;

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

  @OneToMany(() => PartNumber, (p) => p.purId, { eager: false })
  warehouseInputs: PartNumber[];

  @OneToMany(() => PartNumberExport, (exp) => exp.saleAdmin, { eager: false })
  exports: PartNumberExport[];

  @OneToMany(() => Notification, (notification) => notification.user, {
    eager: false,
  })
  notifications: Notification[];

  @OneToMany(() => Member, (member) => member.user, { eager: false })
  members: Member[];

  @OneToOne(() => Employee, (employee) => employee.user)
  employee: Employee;
}
