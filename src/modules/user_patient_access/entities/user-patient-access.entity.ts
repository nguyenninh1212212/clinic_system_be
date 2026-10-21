import { PatientRelationship } from 'src/core/enums/commom.enum';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { User } from '../../users/entities/user.entity';

@Entity('user_patient_access')
@Unique(['userId', 'patientId'])
export class UserPatientAccess extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'patient_id' })
  patientId: string;

  @Column({ type: 'enum', enum: PatientRelationship })
  relationship: PatientRelationship;

  @Column({ name: 'is_legal_guardian', default: false })
  isLegalGuardian: boolean;

  @Column({ type: 'text', nullable: true })
  note: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', eager: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Patient, (patient) => patient.accessList, {
    onDelete: 'CASCADE',
    eager: false,
  })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient;
}
