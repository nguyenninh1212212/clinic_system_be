import { StockReservation } from './entities/stock-reservation.entity';
import { StockReservationsService } from './stock-reservations.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { InventoryService } from './inventory.service';
import { InventoryController } from './inventory.controller';
import { Inventory } from './entities/inventory.entity';
import { Medicine } from '../medicines/entities/medicine.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Inventory, Medicine, StockReservation])],
  controllers: [InventoryController],
  providers: [InventoryService, StockReservationsService, JwtService],
  exports: [InventoryService, StockReservationsService],
})
export class InventoryModule {}
