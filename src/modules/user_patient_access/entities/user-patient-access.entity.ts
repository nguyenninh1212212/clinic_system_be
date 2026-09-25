import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { User } from '../../users/entities/user.entity';
import { Patient } from '../../patients/entities/patient.entity';
import {
  AccessStatus,
  PatientAccessLevel,
  PatientRelationship,
} from 'src/core/enums/commom.enum';

/**
 * Bảng trung gian quản lý quyền truy cập hồ sơ bệnh nhân.
 *
 * Giải quyết vấn đề:
 * - Một User có thể quản lý/đặt lịch cho nhiều hồ sơ Patient (bản thân, con, mẹ, v.v.)
 * - Một hồ sơ Patient có thể được nhiều User hỗ trợ (cả bố lẫn mẹ đặt lịch cho con)
 * - Phân biệt rõ mức quyền: đặt lịch hộ ≠ xem toàn bộ bệnh án
 */
@Entity('user_patient_access')
@Unique(['userId', 'patientId'])
export class UserPatientAccess extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'patient_id' })
  patientId: string;

  /** Mối quan hệ giữa người dùng và hồ sơ bệnh nhân */
  @Column({ type: 'enum', enum: PatientRelationship })
  relationship: PatientRelationship;


  /**
   * Đánh dấu người giám hộ hợp pháp (cha/mẹ của trẻ dưới 16 tuổi,
   * hoặc người được toà án chỉ định giám hộ).
   * Người giám hộ hợp pháp luôn được cấp FULL_ACCESS.
   */
  @Column({ name: 'is_legal_guardian', default: false })
  isLegalGuardian: boolean;

  /**
   * Ghi chú thêm tại thời điểm cấp quyền
   * (VD: "Đặt hộ vì bố không biết dùng điện thoại")
   */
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
