import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateInventoryDto {
  @ApiProperty({ example: 'uuid-medicine' })
  @IsNotEmpty()
  @IsUUID()
  medicineId: string;

  @ApiPropertyOptional({ example: 'KHO-A1' })
  @IsOptional()
  @IsString()
  warehouseLocation?: string;

  @ApiPropertyOptional({ example: 'LOT-2024-001' })
  @IsOptional()
  @IsString()
  batchNumber?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiProperty({ example: 100 })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitCost?: number;
}

export class UpdateInventoryDto extends PartialType(CreateInventoryDto) {}

export class InventoryQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) @Type(() => Number) limit?: number = 10;
  @ApiPropertyOptional() medicineId?: string;
  @ApiPropertyOptional() batchNumber?: string;
  @ApiPropertyOptional() warehouseLocation?: string;
  @ApiPropertyOptional({ example: '2026-09-01' }) expiryFrom?: string;
  @ApiPropertyOptional({ example: '2026-09-30' }) expiryTo?: string;
  @ApiPropertyOptional() quantity?: number;
  @ApiPropertyOptional({ description: 'Lọc lô sắp hết hạn (30 ngày tới)' })
  expiringSoon?: boolean;
  @ApiPropertyOptional({ description: 'Lọc tồn kho thấp' }) lowStock?: boolean;
}
