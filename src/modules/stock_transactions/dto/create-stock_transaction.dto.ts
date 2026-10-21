import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { StockTransactionType } from 'src/core/enums/commom.enum';

export class CreateStockTransactionDto {
  @ApiProperty({ example: 'uuid-inventory' })
  @IsNotEmpty()
  @IsUUID()
  inventoryId: string;

  @ApiProperty({ enum: StockTransactionType })
  @IsNotEmpty()
  @IsEnum(StockTransactionType)
  transactionType: StockTransactionType;

  @ApiProperty({ example: 50, description: 'Số lượng giao dịch (luôn dương)' })
  @IsNotEmpty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({ example: 'prescription-item-uuid' })
  @IsOptional()
  @IsString()
  referenceId?: string;

  @ApiPropertyOptional({ example: 'Nhập hàng theo PO #2024-001' })
  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateStockTransactionDto extends PartialType(
  CreateStockTransactionDto,
) {}

export class StockTransactionQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) @Type(() => Number) limit?: number = 10;
  @ApiPropertyOptional() inventoryId?: string;
  @ApiPropertyOptional({ enum: StockTransactionType })
  transactionType?: StockTransactionType;
  @ApiPropertyOptional() referenceId?: string;
  @ApiPropertyOptional() quantity?: number;
  @ApiPropertyOptional() note?: string;
  @ApiPropertyOptional({ example: '2026-09-01' }) dateFrom?: string;
  @ApiPropertyOptional({ example: '2026-09-30' }) dateTo?: string;
}
