import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntity } from '../../base/base.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { InvoiceItem } from './invoice-item.entity';
import { Prescription } from '../../prescriptions/entities/prescription.entity';
import {
  InvoiceStatus,
  PurchaseChannel,
} from '../../../core/enums/commom.enum';

@Entity('invoices')
export class Invoice extends BaseEntity {
  @Column({ name: 'prescription_id', type: 'uuid', nullable: true })
  prescriptionId: string | null;
  @ManyToOne(() => Prescription, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'prescription_id' })
  prescription: Prescription | null;

  @Column({ type: 'varchar', nullable: true })
  status: InvoiceStatus | null;

  @Column({ name: 'purchase_channel', type: 'varchar', nullable: true })
  purchaseChannel: PurchaseChannel | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  subtotal: string | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_number', unique: true })
  invoiceNumber: string;

  @Column({ name: 'buyer_name' })
  buyerName: string;

  @Column({ name: 'buyer_phone', nullable: true })
  buyerPhone: string;

  @Column({ name: 'buyer_email', nullable: true })
  buyerEmail: string;

  @Column({ name: 'buyer_address', nullable: true })
  buyerAddress: string;

  @Column({ name: 'buyer_tax_code', nullable: true })
  buyerTaxCode: string;

  @Column({ name: 'patient_id', nullable: true })
  patientId: string;

  @Column({
    name: 'total_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  totalAmount: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @ManyToOne(() => Patient, {
    nullable: true,
    eager: false,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient;

  @OneToMany(() => InvoiceItem, (item) => item.invoice, {
    cascade: ['insert', 'update'],
    eager: false,
  })
  items: InvoiceItem[];
}
