import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { User } from './user.entity';

@Entity('user_providers')
@Check("provider::text = 'LOCAL'")
@Unique(['provider', 'providerId'])
export class UserProvider extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, (user) => user.providers, {
    onDelete: 'CASCADE',
    eager: false,
  })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'enum', enum: AuthProvider })
  provider: AuthProvider;

  @Column({ name: 'provider_id' })
  providerId: string;

  @Column({ name: 'provider_email', nullable: true })
  providerEmail: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, any>;
}
