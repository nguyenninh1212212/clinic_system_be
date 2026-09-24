import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { PrescriptionsService } from './prescriptions.service';
import { PrescriptionsController } from './prescriptions.controller';
import { Prescription } from './entities/prescription.entity';
import { PrescriptionItemsModule } from '../prescription_items/prescription_items.module';

@Module({
  imports: [TypeOrmModule.forFeature([Prescription]),PrescriptionItemsModule],
  controllers: [PrescriptionsController],
  providers: [PrescriptionsService, JwtService],
  exports: [PrescriptionsService],
})
export class PrescriptionsModule {}
