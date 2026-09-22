import {
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Doctor } from '../../doctors/entities/doctor.entity';

@Entity('specialties')
export class Specialty extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ unique: true })
  name: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ name: 'icon_url', nullable: true })
  iconUrl: string;

  @OneToMany(() => Doctor, (doctor) => doctor.specialty, { eager: false })
  doctors: Doctor[];
}
