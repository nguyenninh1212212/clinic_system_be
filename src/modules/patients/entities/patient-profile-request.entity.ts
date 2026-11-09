import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';
import { PatientRelationship } from 'src/core/enums/commom.enum';
import type { CreatePatientDto } from '../dto/create-patient.dto';

@Entity('patient_profile_requests')
@Index(['patientAccountId', 'requestKey'], {
  unique: true,
  where: "status = 'PENDING_APPROVAL'",
})
export class PatientProfileRequest {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'patient_account_id', type: 'uuid' })
  patientAccountId: string;
  @ManyToOne(() => PatientAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;
  @Column({ name: 'request_key' }) requestKey: string;
  @Column({ type: 'varchar', default: PatientRelationship.SELF })
  relationship: PatientRelationship;
  @Column({ name: 'profile_data', type: 'jsonb' })
  profileData: CreatePatientDto;
  @Column({ type: 'varchar', default: 'PENDING_APPROVAL' }) status: string;
  @Column({ name: 'reviewed_by_staff_id', type: 'uuid', nullable: true })
  reviewedByStaffId: string | null;
  @ManyToOne('User', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reviewed_by_staff_id' })
  reviewer: import('../../users/entities/user.entity').User;
  @Column({ name: 'patient_id', type: 'uuid', nullable: true }) patientId:
    string | null;
  @ManyToOne('Patient', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_id' })
  patient: import('./patient.entity').Patient;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
