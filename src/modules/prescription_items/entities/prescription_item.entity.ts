import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Prescription } from '../../prescriptions/entities/prescription.entity';
import { Medicine } from '../../medicines/entities/medicine.entity';

@Entity('prescription_items')
export class PrescriptionItem extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'prescription_id' })
  prescriptionId: string;

  @Column({ name: 'medicine_id' })
  medicineId: string;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ comment: 'VD: 1 viên, 2 gói...' })
  dosage: string;

  @Column({ comment: 'VD: 2 lần/ngày' })
  frequency: string;

  @Column({ comment: 'VD: 5 ngày, 1 tuần' })
  duration: string;

  @Column({ type: 'text', nullable: true })
  note: string;

  @ManyToOne(
    () => Prescription,
    (prescription) => prescription.items,
    {   onDelete: 'CASCADE', eager: false, nullable: false },
  )
  @JoinColumn({ name: 'prescription_id' })
  prescription: Prescription;

  @ManyToOne(() => Medicine, (medicine) => medicine.prescriptionItems, {
    eager: false,
    nullable: false,
  })
  @JoinColumn({ name: 'medicine_id' })
  medicine: Medicine;
}
