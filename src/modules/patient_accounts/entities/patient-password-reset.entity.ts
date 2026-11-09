import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { PatientAccount } from './patient-account.entity';

@Entity('patient_password_resets')
export class PatientPasswordReset {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index()
  @Column({ name: 'patient_account_id', type: 'uuid' })
  patientAccountId: string;
  @ManyToOne(() => PatientAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;
  @Column({ name: 'token_digest', unique: true }) tokenDigest: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
