import { Controller, Get, Post, Body, Param, Delete, Query } from '@nestjs/common';
import { StockTransactionsService } from './stock_transactions.service';
import { CreateStockTransactionDto, StockTransactionQueryDto } from './dto/create-stock_transaction.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';

@Controller('stock-transactions')
export class StockTransactionsController {
  constructor(private readonly stockTransactionsService: StockTransactionsService) { }

  @Post()
  create(@Body() createStockTransactionDto: CreateStockTransactionDto) {
    return this.stockTransactionsService.create(createStockTransactionDto);
  }

  @Get()
  findAll(@Query() query: StockTransactionQueryDto) {
    return this.stockTransactionsService.findAll(query);
  }

  @Get('charts')
  async getChartData(@Query() query: ChartQueryDto) {
    return AppResponse.ok(await this.stockTransactionsService.getChartData(query));
  }

  @Get(':id')
  findOne(@Param('id') id: number) {
    return this.stockTransactionsService.findById(id);
  }

  @Delete(':id')
  remove(@Param('id') id: number) {
    return this.stockTransactionsService.remove(id);
  }
}
