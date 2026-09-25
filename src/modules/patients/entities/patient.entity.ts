import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { Gender } from 'src/core/enums/commom.enum';
import { User } from 'src/modules/users/entities/user.entity';
import { UserPatientAccess } from '../../user_patient_access/entities/user-patient-access.entity';

@Entity('patients')
export class Patient extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Mã bệnh nhân nội bộ do hệ thống phát hành (VD: BN-2026-000001).
   * Không thay đổi, là định danh bất biến trong phòng khám.
   */
  @Column({ name: 'patient_code', unique: true, nullable: true })
  patientCode: string;

  @Column({ name: 'full_name' })
  fullName: string;

  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: Date;

  @Column({ type: 'enum', enum: Gender, default: Gender.OTHER })
  gender: Gender;

  /**
   * Bỏ UNIQUE vì người thân (con nhỏ, người già) thường dùng chung SĐT
   * của người bảo hộ. Dùng CCCD/BHYT để định danh duy nhất thay thế.
   */
  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  address: string;

  @Column({ name: 'medical_history', type: 'text', nullable: true })
  medicalHistory: string;

  /**
   * CCCD/CMND — định danh quốc gia. Unique và nullable.
   * Là khóa "hard match" khi liên kết hồ sơ với tài khoản mới đăng ký.
   */
  @Column({ name: 'identity_number', nullable: true, unique: true })
  identityNumber: string;

  /**
   * Mã bảo hiểm y tế — định danh thứ hai. Unique và nullable.
   */
  @Column({ name: 'insurance_code', nullable: true, unique: true })
  insuranceCode: string;

  /**
   * Email bệnh nhân — dùng để tự động link hồ sơ khi bệnh nhân đăng ký tài khoản.
   * Nullable. Bỏ UNIQUE vì người thân có thể khai email của người bảo hộ.
   * Matching bằng email chỉ được dùng kết hợp với các trường khác (soft match).
   */
  @Column({ nullable: true })
  email: string;

  /**
   * FK → User. Null khi bệnh nhân chưa có tài khoản.
   * Được gán tự động trong UsersService.register() khi xác định đúng định danh.
   * Unique: mỗi tài khoản User chỉ là chủ sở hữu chính của 1 hồ sơ bệnh nhân.
   */
  @Column({ name: 'user_id', nullable: true, unique: true })
  userId: string;

  @OneToOne(() => User, { nullable: true, eager: false, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  /** Danh sách quyền truy cập: các User được ủy quyền xem/đặt lịch hộ */
  @OneToMany(() => UserPatientAccess, (access) => access.patient, {
    eager: false,
  })
  accessList: UserPatientAccess[];

  @OneToMany(() => Appointment, (appointment) => appointment.patient, {
    eager: false,
  })
  appointments: Appointment[];
}
