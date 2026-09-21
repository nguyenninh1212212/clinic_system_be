import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  OneToMany,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { User } from '../../users/entities/user.entity';

export enum PositionLevel {
  INTERN = 'INTERN',
  STAFF = 'STAFF',
  MANAGER = 'MANAGER',
  DEPUTY = 'DEPUTY',
  LEADER = 'LEADER',
  DIRECTOR = 'DIRECTOR',
  ADMIN = 'ADMIN',
}

@Entity('positions')
export class Position extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'position_code', unique: true })
  positionCode: string; // Mã vị trí (VD: HR_MANAGER, IT_DEV_SENIOR)

  @Column({ name: 'position_title' })
  positionTitle: string; // Tên vị trí

  @Column({ nullable: true })
  description: string;

  @Column({ name: 'department_id', nullable: true })
  departmentId: number;

  @Column({ type: 'enum', enum: PositionLevel, default: PositionLevel.STAFF })
  level: PositionLevel;

  @OneToMany(() => User, (user) => user.position)
  users: User[];
}
