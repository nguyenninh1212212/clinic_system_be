import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  PatientAccessLevel,
  PatientRelationship,
} from '../../../core/enums/commom.enum';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';
import { Patient } from '../../patients/entities/patient.entity';

@Entity('patient_profile_link_verifications')
export class ProfileLinkVerification {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index()
  @Column({ name: 'patient_account_id', type: 'uuid' })
  patientAccountId: string;
  @ManyToOne(() => PatientAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;
  @Column({ name: 'patient_id', type: 'uuid' }) patientId: string;
  @ManyToOne(() => Patient, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient;
  @Column({ name: 'token_digest', unique: true }) tokenDigest: string;
  @Column({ type: 'varchar' }) relationship: PatientRelationship;
  @Column({ name: 'access_level', type: 'varchar' })
  accessLevel: PatientAccessLevel;
  @Column({ name: 'verified_by_staff_id', type: 'uuid' })
  verifiedByStaffId: string;
  @ManyToOne('User', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'verified_by_staff_id' })
  staff: import('../../users/entities/user.entity').User;
  @Column({ name: 'verification_reference' }) verificationReference: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
