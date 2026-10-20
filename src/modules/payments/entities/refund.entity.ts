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

@Entity('refunds')
export class Refund {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'payment_id', type: 'uuid', nullable: false })
  paymentId: string;
  @Column({
    name: 'amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: false,
  })
  amount: string;
  @Column({ name: 'reason', type: 'text', nullable: false }) reason: string;
  @Column({ name: 'status', type: 'varchar', nullable: false }) status: string;
  @Column({ name: 'merchant_refund_id', type: 'varchar', nullable: false })
  merchantRefundId: string;
  @Column({ name: 'provider_refund_id', type: 'varchar', nullable: true })
  providerRefundId: string | null;
  @Column({ name: 'confirmed_by', type: 'uuid', nullable: true }) confirmedBy:
    string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
  @ManyToOne(() => Payment, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;
}
