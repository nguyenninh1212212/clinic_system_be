import {
  AccessStatus,
  PatientAccessLevel,
  PatientRelationship,
} from 'src/core/enums/commom.enum';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';

@Entity('patient_profile_access')
@Unique(['patientAccountId', 'patientId'])
@Index(['patientId', 'status', 'isActive'])
export class PatientProfileAccess extends BaseEntity {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'patient_account_id', type: 'uuid' })
  patientAccountId: string;
  @Column({ name: 'patient_id', type: 'uuid' }) patientId: string;
  @Column({ type: 'varchar' }) relationship: PatientRelationship;
  @Column({
    name: 'access_level',
    type: 'varchar',
    default: PatientAccessLevel.BOOKING_ONLY,
  })
  accessLevel: PatientAccessLevel;
  @Column({ type: 'varchar', default: AccessStatus.PENDING_APPROVAL })
  status: AccessStatus;
  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;
  @Column({ name: 'verified_by_staff_id', type: 'uuid', nullable: true })
  verifiedByStaffId: string | null;
  @ManyToOne('User', { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'verified_by_staff_id' })
  verifiedByStaff: import('../../users/entities/user.entity').User;
  @Column({ name: 'is_legal_guardian', default: false })
  isLegalGuardian: boolean;
  @Column({ type: 'text', nullable: true }) note: string;
  @ManyToOne(() => PatientAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: PatientAccount;
  @ManyToOne(() => Patient, (patient) => patient.accessList, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient;
}
// Import compatibility for existing domain modules; the entity no longer references User.
export { PatientProfileAccess as UserPatientAccess };
