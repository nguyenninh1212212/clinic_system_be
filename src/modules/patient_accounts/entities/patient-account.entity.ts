import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('patient_accounts')
export class PatientAccount {
  @Column({ name: 'auth_version', type: 'int', default: 0 })
  authVersion: number;
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true })
  @Column({ type: 'varchar', nullable: true })
  email: string | null;
  @Index({ unique: true })
  @Column({ type: 'varchar', nullable: true })
  phone: string | null;
  @Column({ type: 'varchar', nullable: true, select: false }) password:
    string | null;
  @Column({ name: 'full_name' }) fullName: string;
  @Column({ type: 'varchar', nullable: true }) avatar: string | null;
  @Column({ name: 'is_active', default: true }) isActive: boolean;
  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  emailVerifiedAt: Date | null;
  @Column({ name: 'phone_verified_at', type: 'timestamptz', nullable: true })
  phoneVerifiedAt: Date | null;
  @OneToMany('PatientAuthProvider', 'account')
  authProviders: import('./patient-auth-provider.entity').PatientAuthProvider[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
