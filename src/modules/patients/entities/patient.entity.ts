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
import { Appointment } from '../../appointments/entities/appointment.entity';
import { Gender } from 'src/core/enums/commom.enum';
import { User } from 'src/modules/users/entities/user.entity';
import { UserPatientAccess } from '../../user_patient_access/entities/user-patient-access.entity';

@Entity('patients')
export class Patient extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Mã bệnh nhân nội bộ do hệ thống phát hành (VD: BN-2026-000001).
   * Không thay đổi, là định danh bất biến trong phòng khám.
   */
  @Column({ name: 'patient_code', unique: true, nullable: true })
  patientCode: string;

  @Column({ name: 'full_name' })
  fullName: string;

  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: Date;

  @Column({ type: 'enum', enum: Gender, default: Gender.OTHER })
  gender: Gender;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  address: string;

  @Column({ name: 'medical_history', type: 'text', nullable: true })
  medicalHistory: string;

  @Column({ name: 'identity_number', nullable: true, unique: true })
  identityNumber: string;

  @Column({ name: 'insurance_code', nullable: true, unique: true })
  insuranceCode: string;

  @Column({ nullable: true })
  email: string;
  @Column({ name: 'user_id', nullable: true, unique: true })
  userId: string;

  @OneToOne(() => User, { nullable: true, eager: false, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => UserPatientAccess, (access) => access.patient, {
    eager: false,
  })
  accessList: UserPatientAccess[];

  @OneToMany(() => Appointment, (appointment) => appointment.patient, {
    eager: false,
  })
  appointments: Appointment[];
}
