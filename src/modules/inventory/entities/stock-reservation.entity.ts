import {
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';

import { Invoice } from '../../invoices/entities/invoice.entity';
import { Inventory } from './inventory.entity';

@Entity('stock_reservations')
@Unique('UQ_stock_reservations_invoice_inventory', ['invoiceId', 'inventoryId'])
export class StockReservation {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'invoice_id', type: 'uuid', nullable: false })
  invoiceId: string;
  @Column({ name: 'inventory_id', type: 'uuid', nullable: false })
  inventoryId: string;
  @Column({ name: 'quantity', type: 'integer', nullable: false })
  quantity: number;
  @Column({ name: 'status', type: 'varchar', nullable: false }) status: string;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: false })
  expiresAt: Date;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
  @ManyToOne(() => Invoice, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'invoice_id' })
  invoice: Invoice;
  @ManyToOne(() => Inventory, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'inventory_id' })
  inventory: Inventory;
}
