import { CommerceAccessModule } from '../commerce/commerce-access/commerce-access.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { PrescriptionsService } from './prescriptions.service';
import { PrescriptionsController } from './prescriptions.controller';
import { Prescription } from './entities/prescription.entity';
import { PrescriptionItemsModule } from '../prescription_items/prescription_items.module';
import { NotificationsModule } from 'src/gateway/notifications/notifications.module';

@Module({
  imports: [
    CommerceAccessModule,
    TypeOrmModule.forFeature([Prescription]),
    PrescriptionItemsModule,
    NotificationsModule,
  ],
  controllers: [PrescriptionsController],
  providers: [PrescriptionsService, JwtService],
  exports: [PrescriptionsService],
})
export class PrescriptionsModule {}
