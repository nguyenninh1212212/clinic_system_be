import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Medicine } from '../../medicines/entities/medicine.entity';
import { StockTransaction } from '../../stock_transactions/entities/stock_transaction.entity';

@Entity('inventories')
export class Inventory extends BaseEntity {
  @Column({ name: 'reserved_quantity', type: 'int', default: 0 })
  reservedQuantity: number;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'medicine_id' })
  medicineId: string;

  @Column({ name: 'warehouse_location', nullable: true })
  warehouseLocation: string;

  @Column({ name: 'batch_number', nullable: true })
  batchNumber: string;

  @Column({ name: 'expiry_date', type: 'date', nullable: true })
  expiryDate: Date;

  @Column({ name: 'quantity', type: 'int', default: 0 })
  quantity: number;

  @Column({
    name: 'unit_cost',
    type: 'decimal',
    precision: 15,
    scale: 2,
    default: 0,
  })
  unitCost: number;

  @ManyToOne(() => Medicine, (medicine) => medicine.inventories, {
    eager: false,
    nullable: false,
  })
  @JoinColumn({ name: 'medicine_id' })
  medicine: Medicine;

  @OneToMany(() => StockTransaction, (transaction) => transaction.inventory, {
    eager: false,
  })
  transactions: StockTransaction[];
}
