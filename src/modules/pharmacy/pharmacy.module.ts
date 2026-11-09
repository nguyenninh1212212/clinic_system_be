import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommerceAccessModule } from '../commerce/commerce-access/commerce-access.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PharmacyDispensing } from './entities/pharmacy-dispensing.entity';
import { PharmacyController } from './pharmacy.controller';
import { PharmacyService } from './pharmacy.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([PharmacyDispensing]),
    CommerceAccessModule,
    InvoicesModule,
    InventoryModule,
  ],
  controllers: [PharmacyController],
  providers: [PharmacyService],
  exports: [PharmacyService],
})
export class PharmacyModule {}
