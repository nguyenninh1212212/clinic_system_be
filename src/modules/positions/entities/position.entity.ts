import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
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

  @Column({ name: 'position_code', unique: true })
  positionCode: string;

  @Column({ name: 'position_title' })
  positionTitle: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ type: 'enum', enum: PositionLevel, default: PositionLevel.STAFF })
  level: PositionLevel;

  @OneToMany(() => User, (user) => user.position, { eager: false })
  users: User[];
}
