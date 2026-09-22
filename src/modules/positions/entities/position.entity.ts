import {
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { User } from '../../users/entities/user.entity';

export enum PositionLevel {
  INTERN = 'INTERN',
  STAFF = 'STAFF',
  LEADER = 'LEADER',
  DEPUTY = 'DEPUTY',
  MANAGER = 'MANAGER',
  DIRECTOR = 'DIRECTOR',
  ADMIN = 'ADMIN',
}

@Entity('positions')
export class Position extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  /**
   * Mã vị trí, duy nhất trong hệ thống.
   * Ví dụ: BS_CHINH, BS_PGS, QL_TRUONG_PHONG
   */
  @Column({ name: 'position_code', unique: true })
  positionCode: string;

  /** Tên vị trí. Ví dụ: Bác sĩ chính, Trưởng phòng */
  @Column({ name: 'position_title' })
  positionTitle: string;

  /** Mô tả vị trí */
  @Column({ nullable: true, type: 'text' })
  description: string;

  /**
   * Mã phòng ban sở hữu vị trí này (nếu có).
   * Nullable vì có thể là vị trí chung (VD: Giám đốc).
   */
  @Column({ name: 'department_id', nullable: true })
  departmentId: number;

  /** Cấp bậc */
  @Column({ type: 'enum', enum: PositionLevel, default: PositionLevel.STAFF })
  level: PositionLevel;

  /** Nhân viên đang giữ vị trí này */
  @OneToMany(() => User, (user) => user.position, { eager: false })
  users: User[];
}
