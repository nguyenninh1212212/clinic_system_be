import {
  Column,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Examination } from '../../examinations/entities/examination.entity';
import { PrescriptionItem } from '../../prescription_items/entities/prescription_item.entity';
import { PharmacyPrescriptionStatus } from 'src/core/enums/commom.enum';
import { PrescriptionStatus } from '../../../core/enums/commom.enum';

@Entity('prescriptions')
export class Prescription extends BaseEntity {
  @Column({ type: 'varchar', default: PrescriptionStatus.DRAFT })
  status: PrescriptionStatus;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'examination_id', unique: true })
  examinationId: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ name: 'issued_at', type: 'timestamptz', nullable: true })
  issuedAt: Date;

  @Column({ name: 'valid_until', type: 'date', nullable: true })
  validUntil: Date;

  @Column({
    name: 'pharmacy_status',
    type: 'enum',
    enum: PharmacyPrescriptionStatus,
    default: PharmacyPrescriptionStatus.PROCESSING,
  })
  pharmacyStatus: PharmacyPrescriptionStatus;

  @OneToOne(() => Examination, (examination) => examination.prescription, {
    eager: false,
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'examination_id' })
  examination: Examination;

  @OneToMany(() => PrescriptionItem, (item) => item.prescription, {
    eager: false,
    cascade: true,
  })
  items: PrescriptionItem[];
}
