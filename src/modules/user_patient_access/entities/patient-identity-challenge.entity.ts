import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';
import { Patient } from '../../patients/entities/patient.entity';

/** OTP verification evidence. Never store a plaintext OTP, identity number or phone. */
@Entity('patient_identity_challenges')
@Index(['patientAccountId', 'createdAt'])
export class PatientIdentityChallenge {
  @PrimaryColumn('uuid') id: string;
  @Column({ name: 'patient_account_id', type: 'uuid' })
  patientAccountId: string;
  @ManyToOne(() => PatientAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;
  // Null also represents an ineligible lookup, keeping the public response identical.
  @Column({ name: 'patient_id', type: 'uuid', nullable: true }) patientId:
    string | null;
  @ManyToOne(() => Patient, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient | null;
  @Column({ name: 'otp_digest' }) otpDigest: string;
  @Column({ name: 'contact_digest', nullable: true, type: 'varchar' })
  contactDigest: string | null;
  @Column({ default: 0 }) attempts: number;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;
  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
