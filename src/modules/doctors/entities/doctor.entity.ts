import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { User } from '../../users/entities/user.entity';
import { Specialty } from '../../specialties/entities/specialty.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { DoctorDegree } from 'src/core/enums/commom.enum';


@Entity('doctors')
export class Doctor extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', unique: true })
  userId: string;

  @Column({ name: 'specialty_id', nullable: true })
  specialtyId: number;

  @Column({ name: 'license_number', unique: true })
  licenseNumber: string;

  @Column({ type: 'text', nullable: true })
  bio: string;

  @Column({
    type: 'enum',
    enum: DoctorDegree,
    default: DoctorDegree.MD,
  })
  degree: DoctorDegree;

  @Column({ name: 'years_of_experience', type: 'int', default: 0 })
  yearsOfExperience: number;

  @OneToOne(() => User, { eager: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Specialty, (specialty) => specialty.doctors, {
    eager: false,
    nullable: true,
  })
  @JoinColumn({ name: 'specialty_id' })
  specialty: Specialty;

  @OneToMany(() => Appointment, (appointment) => appointment.doctor, {
    eager: false,
  })
  appointments: Appointment[];
}
