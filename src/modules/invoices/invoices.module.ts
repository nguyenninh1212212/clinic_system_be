import { CommerceAccessModule } from '../commerce/commerce-access/commerce-access.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PurchaseInvoicesController } from './purchase-invoices.controller';
import { PurchaseInvoicesService } from './purchase-invoices.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Invoice } from './entities/invoice.entity';
import { InvoiceItem } from './entities/invoice-item.entity';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';
import { Medicine } from '../medicines/entities/medicine.entity';
import { Patient } from '../patients/entities/patient.entity';

@Module({
  imports: [
    CommerceAccessModule,
    InventoryModule,
    TypeOrmModule.forFeature([Invoice, InvoiceItem, Medicine, Patient]),
  ],
  controllers: [InvoicesController, PurchaseInvoicesController],
  providers: [InvoicesService, PurchaseInvoicesService],
  exports: [InvoicesService, PurchaseInvoicesService],
})
export class InvoicesModule {}
