import {
  CreateDateColumn,
  UpdateDateColumn,
  Column,
  BaseEntity as TypeOrmBase,
  JoinColumn,
  ManyToOne,
} from 'typeorm';
import type { PatientAccount } from '../patient_accounts/entities/patient-account.entity';
import type { User } from '../users/entities/user.entity';

export abstract class BaseEntity extends TypeOrmBase {
  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt: Date;

  @Column({ name: 'created_by', nullable: true })
  createdBy: string;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy: string;

  @Column({
    name: 'created_by_patient_account_id',
    type: 'uuid',
    nullable: true,
  })
  createdByPatientAccountId: string | null;
  @Column({
    name: 'updated_by_patient_account_id',
    type: 'uuid',
    nullable: true,
  })
  updatedByPatientAccountId: string | null;
  @ManyToOne('PatientAccount', {
    eager: false,
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'created_by_patient_account_id' })
  createdByPatientAccount: PatientAccount;
  @ManyToOne('PatientAccount', {
    eager: false,
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'updated_by_patient_account_id' })
  updatedByPatientAccount: PatientAccount;

  // Resolving the target by name avoids importing a subclass while its base is loading.
  @ManyToOne('User', { eager: false, nullable: true })
  @JoinColumn({ name: 'created_by', referencedColumnName: 'id' })
  createdByUser: User;

  @ManyToOne('User', { eager: false, nullable: true })
  @JoinColumn({ name: 'updated_by', referencedColumnName: 'id' })
  updatedByUser: User;
}
