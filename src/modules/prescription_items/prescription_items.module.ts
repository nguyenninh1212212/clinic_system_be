import { CommerceAccessModule } from '../commerce/commerce-access/commerce-access.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { PrescriptionItemsService } from './prescription_items.service';
import { PrescriptionItemsController } from './prescription_items.controller';
import { PrescriptionItem } from './entities/prescription_item.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import { NotificationsModule } from 'src/gateway/notifications/notifications.module';

@Module({
  imports: [
    CommerceAccessModule,
    TypeOrmModule.forFeature([PrescriptionItem, Prescription]),
    NotificationsModule,
  ],
  controllers: [PrescriptionItemsController],
  providers: [PrescriptionItemsService, JwtService],
  exports: [PrescriptionItemsService],
})
export class PrescriptionItemsModule {}
