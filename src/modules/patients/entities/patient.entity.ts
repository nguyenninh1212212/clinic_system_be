import { Gender } from 'src/core/enums/commom.enum';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';
import {
  Column,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { BaseEntity } from '../../base/base.entity';
import { UserPatientAccess } from '../../user_patient_access/entities/user-patient-access.entity';

@Entity('patients')
export class Patient extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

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
  @Column({
    name: 'patient_account_id',
    type: 'uuid',
    nullable: true,
    unique: true,
  })
  patientAccountId: string | null;

  @Column({
    name: 'ownership_verified_at',
    type: 'timestamptz',
    nullable: true,
  })
  ownershipVerifiedAt: Date | null;

  @OneToOne(() => PatientAccount, {
    nullable: true,
    eager: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;

  @OneToMany(() => UserPatientAccess, (access) => access.patient, {
    eager: false,
  })
  accessList: UserPatientAccess[];

  @OneToMany(() => Appointment, (appointment) => appointment.patient, {
    eager: false,
  })
  appointments: Appointment[];
}
