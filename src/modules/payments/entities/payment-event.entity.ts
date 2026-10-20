import {
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Payment } from './payment.entity';

@Entity('payment_events')
export class PaymentEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'payment_id', type: 'uuid', nullable: false })
  paymentId: string;
  @Column({ name: 'event_type', type: 'varchar', nullable: false })
  eventType: string;
  @Column({ name: 'dedupe_key', type: 'varchar', nullable: false })
  dedupeKey: string;
  @Column({ name: 'details', type: 'jsonb', nullable: false }) details: Record<
    string,
    unknown
  >;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
  @ManyToOne(() => Payment, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;
}
