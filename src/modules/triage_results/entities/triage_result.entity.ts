import { TriageLevel } from 'src/core/enums/commom.enum';
import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { BaseEntity } from '../../base/base.entity';

@Entity('triage_results')
export class TriageResult extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'appointment_id', unique: true })
  appointmentId: string;

  @Column({
    name: 'blood_pressure',
    nullable: true,
    comment: 'VD: 120/80 mmHg',
  })
  bloodPressure: string;

  @Column({
    name: 'heart_rate',
    type: 'int',
    nullable: true,
    comment: 'nhịp/phút',
  })
  heartRate: number;

  @Column({
    name: 'temperature',
    type: 'decimal',
    precision: 4,
    scale: 1,
    nullable: true,
    comment: '°C',
  })
  temperature: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
    comment: 'kg',
  })
  weight: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
    comment: 'cm',
  })
  height: number;

  @Column({ name: 'spo2', type: 'int', nullable: true, comment: '% SpO2' })
  spo2: number;

  @Column({ name: 'chief_complaint', type: 'text', nullable: true })
  chiefComplaint: string;

  @Column({
    name: 'triage_level',
    type: 'enum',
    enum: TriageLevel,
    default: TriageLevel.LEVEL_4,
  })
  triageLevel: TriageLevel;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ name: 'triaged_at', type: 'timestamptz', nullable: true })
  triagedAt: Date;

  @OneToOne(() => Appointment, (appointment) => appointment.triageResult, {
    eager: false,
  })
  @JoinColumn({ name: 'appointment_id' })
  appointment: Appointment;
}
