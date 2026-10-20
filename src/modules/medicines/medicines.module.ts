import { CommerceAccessModule } from '../commerce/commerce-access/commerce-access.module';
import { MedicinePricesController } from './medicine-prices.controller';
import { MedicinePricesService } from './medicine-prices.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { MedicinesService } from './medicines.service';
import { MedicinesController } from './medicines.controller';
import { Medicine } from './entities/medicine.entity';

@Module({
  imports: [CommerceAccessModule, TypeOrmModule.forFeature([Medicine])],
  controllers: [MedicinesController, MedicinePricesController],
  providers: [MedicinesService, MedicinePricesService, JwtService],
  exports: [MedicinesService],
})
export class MedicinesModule {}
