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
import { Prescription } from '../../prescriptions/entities/prescription.entity';

@Entity('pharmacy_dispensings')
export class PharmacyDispensing {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'invoice_id', type: 'uuid', nullable: false })
  invoiceId: string;
  @Column({ name: 'prescription_id', type: 'uuid', nullable: false })
  prescriptionId: string;
  @Column({ name: 'status', type: 'varchar', nullable: false }) status: string;
  @Column({ name: 'prepared_by', type: 'uuid', nullable: true }) preparedBy:
    string | null;
  @Column({ name: 'dispensed_by', type: 'uuid', nullable: true }) dispensedBy:
    string | null;
  @Column({ name: 'prepared_at', type: 'timestamptz', nullable: true })
  preparedAt: Date | null;
  @Column({ name: 'dispensed_at', type: 'timestamptz', nullable: true })
  dispensedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
  @ManyToOne(() => Invoice, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'invoice_id' })
  invoice: Invoice;
  @ManyToOne(() => Prescription, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'prescription_id' })
  prescription: Prescription;
}
