import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { MedicineCategory } from 'src/core/enums/commom.enum';

export class CreateMedicineDto {
  @ApiProperty({ example: 'Amoxicillin 500mg' })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiPropertyOptional({ example: 'Amoxicillin' })
  @IsOptional()
  @IsString()
  genericName?: string;

  @ApiProperty({ example: 'viên' })
  @IsNotEmpty()
  @IsString()
  unit: string;

  @ApiProperty({ enum: MedicineCategory, example: MedicineCategory.ANTIBIOTIC })
  @IsNotEmpty()
  @IsEnum(MedicineCategory)
  category: MedicineCategory;

  @ApiPropertyOptional({ example: 'Kháng sinh nhóm penicillin' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minStockLevel?: number;

  @ApiProperty({
    example: 10000,
    description: 'Giá bán bắt buộc, là số không âm',
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  sellingPrice: number;

  @ApiPropertyOptional({ example: 'Công ty Dược phẩm ABC' })
  @IsOptional()
  @IsString()
  manufacturer?: string;

  @ApiPropertyOptional({ example: 'VN-12345-18' })
  @IsOptional()
  @IsString()
  registrationNumber?: string;
}

export class UpdateMedicineDto extends PartialType(CreateMedicineDto) {}

export class MedicineQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) @Type(() => Number) limit?: number = 10;
  @ApiPropertyOptional({
    description: 'Tìm theo tên, tên generic, nhà sản xuất',
  })
  search?: string;
  @ApiPropertyOptional({ enum: MedicineCategory }) category?: MedicineCategory;
  @ApiPropertyOptional({
    description: 'Lọc thuốc sắp hết (dưới mức tối thiểu)',
  })
  lowStock?: boolean;
  @ApiPropertyOptional() genericName?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional() manufacturer?: string;
  @ApiPropertyOptional() registrationNumber?: string;
  @ApiPropertyOptional() isActive?: boolean;
}
