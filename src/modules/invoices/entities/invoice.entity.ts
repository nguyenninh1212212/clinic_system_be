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

@Entity('invoices')
export class Invoice extends BaseEntity {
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

  @Column({ name: 'total_amount', type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalAmount: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @ManyToOne(() => Patient, { nullable: true, eager: false, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'patient_id' })
  patient: Patient;

  @OneToMany(() => InvoiceItem, (item) => item.invoice, {
    cascade: ['insert', 'update'],
    eager: false,
  })
  items: InvoiceItem[];
}
