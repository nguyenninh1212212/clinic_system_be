import {
  BaseEntity,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Patient } from '../../patients/entities/patient.entity';
import { Doctor } from '../../doctors/entities/doctor.entity';
import { TriageResult } from '../../triage_results/entities/triage_result.entity';
import { Examination } from '../../examinations/entities/examination.entity';
import { AppointmentStatus } from 'src/core/enums/commom.enum';



@Entity('appointments')
export class Appointment extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'patient_id' })
  patientId: string;

  @Column({ name: 'doctor_id', nullable: true })
  doctorId: string;

  @Column({ name: 'appointment_date', type: 'timestamptz' })
  appointmentDate: Date;

  @Column({
    type: 'enum',
    enum: AppointmentStatus,
    default: AppointmentStatus.PENDING,
  })
  status: AppointmentStatus;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ name: 'queue_number', type: 'int', nullable: true })
  queueNumber: number;

  @ManyToOne(() => Patient, (patient) => patient.appointments, {
    eager: false,
    nullable: false,
  })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient;

  @ManyToOne(() => Doctor, (doctor) => doctor.appointments, {
    eager: false,
    nullable: true,
  })
  @JoinColumn({ name: 'doctor_id' })
  doctor: Doctor;

  @OneToOne(() => TriageResult, (triage) => triage.appointment, {
    eager: false,
    nullable: true,
  })
  triageResult: TriageResult;

  @OneToOne(() => Examination, (exam) => exam.appointment, {
    eager: false,
    nullable: true,
  })
  examination: Examination;
}
