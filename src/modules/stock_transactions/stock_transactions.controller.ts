import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { StockTransactionsService } from './stock_transactions.service';
import { CreateStockTransactionDto } from './dto/create-stock_transaction.dto';
import { UpdateStockTransactionDto } from './dto/update-stock_transaction.dto';

@Controller('stock-transactions')
export class StockTransactionsController {
  constructor(private readonly stockTransactionsService: StockTransactionsService) {}

  @Post()
  create(@Body() createStockTransactionDto: CreateStockTransactionDto) {
    return this.stockTransactionsService.create(createStockTransactionDto);
  }

  @Get()
  findAll() {
    return this.stockTransactionsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.stockTransactionsService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateStockTransactionDto: UpdateStockTransactionDto) {
    return this.stockTransactionsService.update(+id, updateStockTransactionDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.stockTransactionsService.remove(+id);
  }
}
