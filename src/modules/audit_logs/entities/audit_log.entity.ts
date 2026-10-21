import { User } from 'src/modules/users/entities/user.entity';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum AuditAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  READ = 'READ',
  LOGIN = 'LOGIN',
  LOGOUT = 'LOGOUT',
}

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ type: 'enum', enum: AuditAction })
  action: AuditAction;

  @Column({ name: 'user_id', nullable: true })
  userId: string;

  @Column({ name: 'patient_account_id', type: 'uuid', nullable: true })
  patientAccountId: string | null;

  @ManyToOne('PatientAccount', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: import('../../patient_accounts/entities/patient-account.entity').PatientAccount;

  @Column({ name: 'entity_name' })
  entityName: string;

  @Column({ name: 'entity_id', nullable: true })
  entityId: string;

  @Column({ type: 'jsonb', name: 'old_value', nullable: true })
  oldValue: Record<string, any>;

  @Column({ type: 'jsonb', name: 'new_value', nullable: true })
  newValue: Record<string, any>;

  @Column({ name: 'ip_address', nullable: true })
  ipAddress: string;

  @Column({ nullable: true, type: 'text' })
  userAgent: string;

  @ManyToOne(() => User, { eager: false, nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}
