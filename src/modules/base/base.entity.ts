import {
  CreateDateColumn,
  UpdateDateColumn,
  Column,
  BaseEntity as TypeOrmBase,
  JoinColumn,
  ManyToOne,
} from 'typeorm';
import type { User } from '../users/entities/user.entity';

export abstract class BaseEntity extends TypeOrmBase {
  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt: Date;

  @Column({ name: 'created_by', nullable: true })
  createdBy: string;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy: string;

  // Resolving the target by name avoids importing a subclass while its base is loading.
  @ManyToOne('User', { eager: false, nullable: true })
  @JoinColumn({ name: 'created_by', referencedColumnName: 'id' })
  createdByUser: User;

  @ManyToOne('User', { eager: false, nullable: true })
  @JoinColumn({ name: 'updated_by', referencedColumnName: 'id' })
  updatedByUser: User;
}
