import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { StockTransactionsService } from './stock_transactions.service';
import { StockTransactionsController } from './stock_transactions.controller';
import { StockTransaction } from './entities/stock_transaction.entity';

@Module({
  imports: [TypeOrmModule.forFeature([StockTransaction])],
  controllers: [StockTransactionsController],
  providers: [StockTransactionsService, JwtService],
  exports: [StockTransactionsService],
})
export class StockTransactionsModule {}
