import { Controller, Get, Post, Body, Patch, Param, Delete, Query } from '@nestjs/common';
import { StockTransactionsService } from './stock_transactions.service';
import { CreateStockTransactionDto, StockTransactionQueryDto } from './dto/create-stock_transaction.dto';
import { UpdateStockTransactionDto } from './dto/update-stock_transaction.dto';

@Controller('stock-transactions')
export class StockTransactionsController {
  constructor(private readonly stockTransactionsService: StockTransactionsService) {}

  @Post()
  create(@Body() createStockTransactionDto: CreateStockTransactionDto) {
    return this.stockTransactionsService.create(createStockTransactionDto);
  }

  @Get()
  findAll(@Query() query: StockTransactionQueryDto) {
    return this.stockTransactionsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.stockTransactionsService.findById(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.stockTransactionsService.remove(id);
  }
}
