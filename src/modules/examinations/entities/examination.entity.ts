import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { Doctor } from '../../doctors/entities/doctor.entity';
import { Prescription } from '../../prescriptions/entities/prescription.entity';

@Entity('examinations')
export class Examination extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'appointment_id', unique: true })
  appointmentId: string;

  @Column({ name: 'doctor_id' })
  doctorId: string;

  @Column({ type: 'text', nullable: true })
  diagnosis: string;

  @Column({ name: 'clinical_notes', type: 'text', nullable: true })
  clinicalNotes: string;

  @Column({ name: 'icd10_code', nullable: true, comment: 'Mã ICD-10' })
  icd10Code: string;

  @Column({ name: 'follow_up_date', type: 'date', nullable: true })
  followUpDate: Date;

  @Column({ name: 'examined_at', type: 'timestamptz', nullable: true })
  examinedAt: Date;

  @OneToOne(() => Appointment, (appointment) => appointment.examination, {
    eager: false,
    cascade: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'appointment_id' })
  appointment: Appointment;

  @ManyToOne(() => Doctor, { eager: false, nullable: false })
  @JoinColumn({ name: 'doctor_id' })
  doctor: Doctor;

  @OneToOne(() => Prescription, (prescription) => prescription.examination, {
    eager: false,
    nullable: true,
  })
  prescription: Prescription;
}
