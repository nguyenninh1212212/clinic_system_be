import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { Doctor } from '../../doctors/entities/doctor.entity';
import { TriageResult } from '../../triage_results/entities/triage_result.entity';
import { Examination } from '../../examinations/entities/examination.entity';
import { AppointmentStatus, BookingType } from 'src/core/enums/commom.enum';
import { User } from '../../users/entities/user.entity';

@Entity('appointments')
export class Appointment extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Bệnh nhân thực sự đến khám (người sẽ vào phòng bác sĩ) */
  @Column({ name: 'patient_id' })
  patientId: string;

  /**
   * Tài khoản User thực hiện thao tác đặt lịch (nhấn nút "Đặt lịch").
   * Nullable vì lễ tân có thể tạo walk-in không qua app, hoặc đặt qua quầy.
   * QUAN TRỌNG: bookedByUserId ≠ patientId trong trường hợp đặt lịch hộ.
   */
  @Column({ name: 'booked_by_user_id', nullable: true })
  bookedByUserId: string;

  /**
   * Phân loại nguồn gốc cuộc hẹn:
   * - SELF: người dùng tự đặt cho bản thân
   * - PROXY_FAMILY: đặt hộ cho người thân qua app
   * - RECEPTION_WALK_IN: lễ tân/bác sĩ tạo tại quầy tiếp nhận
   */
  @Column({
    name: 'booking_type',
    type: 'enum',
    enum: BookingType,
    default: BookingType.SELF,
  })
  bookingType: BookingType;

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

  /**
   * Người đặt lịch hộ (có thể khác patient).
   * Nullable vì walk-in tại quầy không có tài khoản user gắn với booking.
   */
  @ManyToOne(() => User, { nullable: true, eager: false, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'booked_by_user_id' })
  bookedByUser: User;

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
