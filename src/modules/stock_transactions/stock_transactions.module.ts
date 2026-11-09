import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { StockTransactionsService } from './stock_transactions.service';
import { StockTransactionsController } from './stock_transactions.controller';
import { StockTransaction } from './entities/stock_transaction.entity';
import { AuditLogsModule } from '../audit_logs/audit_logs.module';
import { JwtGuard } from 'src/core/guards/jwt.guard';

@Module({
  imports: [TypeOrmModule.forFeature([StockTransaction]), AuditLogsModule],
  controllers: [StockTransactionsController],
  providers: [StockTransactionsService, JwtService, JwtGuard],
  exports: [StockTransactionsService],
})
export class StockTransactionsModule {}
