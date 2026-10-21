import { User } from 'src/modules/users/entities/user.entity';
import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from 'src/modules/base/base.entity';

@Entity('notifications')
@Check('(user_id IS NOT NULL)::int + (patient_account_id IS NOT NULL)::int = 1')
export class Notification extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ type: 'varchar', name: 'title' })
  title: string;

  @Column({ type: 'varchar', name: 'message' })
  message: string;

  @Column({ type: 'varchar', name: 'type' })
  type: string;

  @Column({ type: 'varchar', name: 'link' })
  link: string;

  @Column({ type: 'boolean', name: 'is_read', default: false })
  isRead: boolean;

  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId: string | null;

  @Column({ type: 'uuid', name: 'patient_account_id', nullable: true })
  patientAccountId: string | null;

  @ManyToOne('PatientAccount', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_account_id' })
  account: import('../../patient_accounts/entities/patient-account.entity').PatientAccount;

  @ManyToOne(() => User, (user) => user.notifications, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'user_id', referencedColumnName: 'id' })
  user: User;
}
