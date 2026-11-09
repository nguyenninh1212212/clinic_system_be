import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreatePrescriptionItemDto {
  @ApiProperty({ example: 'uuid-prescription' })
  @IsNotEmpty()
  @IsUUID()
  prescriptionId: string;

  @ApiProperty({ example: 'uuid-medicine' })
  @IsNotEmpty()
  @IsUUID()
  medicineId: string;

  @ApiProperty({ example: 30 })
  @IsNotEmpty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiProperty({ example: '1 viên' })
  @IsNotEmpty()
  @IsString()
  dosage: string;

  @ApiProperty({ example: '2 lần/ngày' })
  @IsNotEmpty()
  @IsString()
  frequency: string;

  @ApiProperty({ example: '7 ngày' })
  @IsNotEmpty()
  @IsString()
  duration: string;

  @ApiPropertyOptional({ example: 'Uống sau ăn no' })
  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdatePrescriptionItemDto extends PartialType(
  CreatePrescriptionItemDto,
) {}
