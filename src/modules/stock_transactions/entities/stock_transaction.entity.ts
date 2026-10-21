import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Inventory } from '../../inventory/entities/inventory.entity';
import { StockTransactionType } from 'src/core/enums/commom.enum';

@Entity('stock_transactions')
export class StockTransaction extends BaseEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'inventory_id' })
  inventoryId: string;

  @Column({
    name: 'transaction_type',
    type: 'enum',
    enum: StockTransactionType,
  })
  transactionType: StockTransactionType;

  @Column({ type: 'int' })
  quantity: number;

  @Column({
    name: 'quantity_before',
    type: 'int',
    nullable: true,
    comment: 'Tồn kho trước giao dịch',
  })
  quantityBefore: number;

  @Column({
    name: 'quantity_after',
    type: 'int',
    nullable: true,
    comment: 'Tồn kho sau giao dịch',
  })
  quantityAfter: number;

  @Column({
    name: 'reference_id',
    nullable: true,
    comment: 'PrescriptionItem ID hoặc Purchase Order ID',
  })
  referenceId: string;

  @Column({ type: 'text', nullable: true })
  note: string;

  @Column({ name: 'transacted_at', type: 'timestamptz', nullable: true })
  transactedAt: Date;

  @ManyToOne(() => Inventory, (inventory) => inventory.transactions, {
    eager: false,
    nullable: false,
  })
  @JoinColumn({ name: 'inventory_id' })
  inventory: Inventory;
}
