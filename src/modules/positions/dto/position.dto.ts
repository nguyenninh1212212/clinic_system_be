import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { PositionLevel } from '../entities/position.entity';

// ──────────────────────────────────────────────────────────────
// Create
// ──────────────────────────────────────────────────────────────
export class CreatePositionDto {
  @ApiProperty({ example: 'BS_CHINH', description: 'Mã vị trí, duy nhất' })
  @IsNotEmpty({ message: 'Mã vị trí không được để trống' })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  positionCode: string;

  @ApiProperty({ example: 'Bác sĩ chính', description: 'Tên vị trí' })
  @IsNotEmpty({ message: 'Tên vị trí không được để trống' })
  @IsString()
  @MaxLength(100)
  positionTitle: string;

  @ApiPropertyOptional({ example: 'Bác sĩ phụ trách điều trị chính' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: 1, description: 'ID phòng ban (nếu có)' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  departmentId?: number;

  @ApiProperty({ enum: PositionLevel, example: PositionLevel.STAFF })
  @IsNotEmpty({ message: 'Cấp bậc không được để trống' })
  @IsEnum(PositionLevel, { message: 'Cấp bậc không hợp lệ' })
  level: PositionLevel;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ──────────────────────────────────────────────────────────────
// Update (tất cả field là optional)
// ──────────────────────────────────────────────────────────────
export class UpdatePositionDto extends PartialType(CreatePositionDto) {}

// ──────────────────────────────────────────────────────────────
// Query / Filter
// ──────────────────────────────────────────────────────────────
export class PositionQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page?: number = 1;

  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number = 10;

  @ApiPropertyOptional({ description: 'Tìm theo mã hoặc tên vị trí' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: PositionLevel })
  @IsOptional()
  @IsEnum(PositionLevel)
  level?: PositionLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  departmentId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;
}
