import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Medicine } from '../../medicines/entities/medicine.entity';
import { Invoice } from './invoice.entity';
import { PrescriptionItem } from '../../prescription_items/entities/prescription_item.entity';
import { InvoiceItemType } from 'src/core/enums/commom.enum';

@Entity('invoice_items')
export class InvoiceItem extends BaseEntity {
  @Column({ name: 'prescription_item_id', type: 'uuid', nullable: true })
  prescriptionItemId: string | null;
  @ManyToOne(() => PrescriptionItem, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'prescription_item_id' })
  prescriptionItem: PrescriptionItem | null;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_id' })
  invoiceId: string;

  @Column({ name: 'medicine_id', nullable: true })
  medicineId: string;

  @Column({ type: 'enum', enum: InvoiceItemType })
  itemType: InvoiceItemType;

  @Column({ nullable: true })
  description: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  quantity: string;

  @Column({ name: 'unit_price', type: 'numeric', precision: 14, scale: 2 })
  unitPrice: string;

  @Column({ name: 'line_total', type: 'numeric', precision: 14, scale: 2 })
  lineTotal: string;

  @ManyToOne(() => Invoice, (invoice) => invoice.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'invoice_id' })
  invoice: Invoice;

  @ManyToOne(() => Medicine, {
    nullable: true,
    eager: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'medicine_id' })
  medicine: Medicine;
}
