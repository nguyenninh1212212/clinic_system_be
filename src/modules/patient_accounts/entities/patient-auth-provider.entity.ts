import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { AuthProvider } from '../../../core/enums/commom.enum';
import { PatientAccount } from './patient-account.entity';

@Entity('patient_auth_providers')
@Unique(['provider', 'providerUserId'])
@Unique(['patientAccountId', 'provider'])
export class PatientAuthProvider {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'patient_account_id', type: 'uuid' })
  patientAccountId: string;
  @ManyToOne(() => PatientAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;
  @Column({ type: 'varchar' }) provider: AuthProvider;
  @Column({ name: 'provider_user_id' }) providerUserId: string;
  @Column({ name: 'provider_email', type: 'varchar', nullable: true })
  providerEmail: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
