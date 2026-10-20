import {
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Invoice } from '../../invoices/entities/invoice.entity';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'invoice_id', type: 'uuid', nullable: false })
  invoiceId: string;
  @Column({ name: 'method', type: 'varchar', nullable: false }) method: string;
  @Column({ name: 'provider', type: 'varchar', nullable: false })
  provider: string;
  @Column({ name: 'status', type: 'varchar', nullable: false }) status: string;
  @Column({
    name: 'amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: false,
  })
  amount: string;
  @Column({ name: 'app_trans_id', type: 'varchar', nullable: true })
  appTransId: string | null;
  @Column({ name: 'zp_trans_id', type: 'varchar', nullable: true }) zpTransId:
    string | null;
  @Column({ name: 'checkout_url', type: 'text', nullable: true }) checkoutUrl:
    string | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: false })
  expiresAt: Date;
  @Column({ name: 'confirmed_by', type: 'uuid', nullable: true }) confirmedBy:
    string | null;
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
  @ManyToOne(() => Invoice, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'invoice_id' })
  invoice: Invoice;
}
