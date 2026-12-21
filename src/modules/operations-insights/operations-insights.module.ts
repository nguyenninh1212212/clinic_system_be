import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Appointment } from '../appointments/entities/appointment.entity';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import { Inventory } from '../inventory/entities/inventory.entity';
import { Medicine } from '../medicines/entities/medicine.entity';
import { StockTransaction } from '../stock_transactions/entities/stock_transaction.entity';
import { OperationsInsightsController } from './operations-insights.controller';
import { OperationsInsightsService } from './operations-insights.service';

@Module({
  imports: [TypeOrmModule.forFeature([Appointment, DoctorShift, Inventory, Medicine, StockTransaction])],
  controllers: [OperationsInsightsController],
  providers: [OperationsInsightsService, JwtService],
})
export class OperationsInsightsModule {}
