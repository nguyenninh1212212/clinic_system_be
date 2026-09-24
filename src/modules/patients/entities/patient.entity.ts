import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { Gender } from 'src/core/enums/commom.enum';
import { User } from 'src/modules/users/entities/user.entity';

@Entity('patients')
export class Patient extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'full_name' })
  fullName: string;

  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: Date;

  @Column({ type: 'enum', enum: Gender, default: Gender.OTHER })
  gender: Gender;

  @Column({ nullable: true, unique: true })
  phone: string;

  @Column({ nullable: true })
  address: string;

  @Column({ name: 'medical_history', type: 'text', nullable: true })
  medicalHistory: string;

  @Column({ name: 'identity_number', nullable: true, unique: true })
  identityNumber: string;

  /**
   * Email bệnh nhân — dùng để tự động link hồ sơ khi bệnh nhân đăng ký tài khoản.
   * Nullable vì bác sĩ có thể tạo hồ sơ mà chưa biết email.
   */
  @Column({ nullable: true, unique: true })
  email: string;

  /**
   * FK → User. Null khi bệnh nhân chưa có tài khoản.
   * Được gán tự động trong UsersService.register() khi email trùng khớp.
   */
  @Column({ name: 'user_id', nullable: true, unique: true })
  userId: string;

  @ManyToOne(() => User, { nullable: true, eager: false, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => Appointment, (appointment) => appointment.patient, {
    eager: false,
  })
  appointments: Appointment[];
}
