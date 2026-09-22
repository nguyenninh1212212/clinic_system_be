import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { PrescriptionItemsService } from './prescription_items.service';
import { PrescriptionItemsController } from './prescription_items.controller';
import { PrescriptionItem } from './entities/prescription_item.entity';

@Module({
  imports: [TypeOrmModule.forFeature([PrescriptionItem])],
  controllers: [PrescriptionItemsController],
  providers: [PrescriptionItemsService, JwtService],
  exports: [PrescriptionItemsService],
})
export class PrescriptionItemsModule {}
