import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { RolesGuard } from 'src/core/guards/roles.guard';
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StockTransactionsService } from './stock_transactions.service';
import {
  CreateStockTransactionDto,
  StockTransactionQueryDto,
} from './dto/create-stock_transaction.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';
import { AuditLog } from 'src/core/decorators/audit-log.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';

@UseGuards(JwtGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER, UserRole.STAFF)
@Controller('stock-transactions')
export class StockTransactionsController {
  constructor(
    private readonly stockTransactionsService: StockTransactionsService,
  ) {}

  @Post()
  @AuditLog('stock_transactions')
  create(@Body() createStockTransactionDto: CreateStockTransactionDto) {
    return this.stockTransactionsService.create(createStockTransactionDto);
  }

  @Get()
  findAll(@Query() query: StockTransactionQueryDto) {
    return this.stockTransactionsService.findAll(query);
  }

  @Get('charts')
  async getChartData(@Query() query: ChartQueryDto) {
    return AppResponse.ok(
      await this.stockTransactionsService.getChartData(query),
    );
  }

  @Get(':id')
  findOne(@Param('id') id: number) {
    return this.stockTransactionsService.findById(id);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @AuditLog('stock_transactions')
  remove(@Param('id') id: number) {
    return this.stockTransactionsService.remove(id);
  }
}
