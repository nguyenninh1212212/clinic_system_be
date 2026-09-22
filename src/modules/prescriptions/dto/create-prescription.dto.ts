import { IsDateString, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreatePrescriptionDto {
  @ApiProperty({ example: 'uuid-examination' })
  @IsNotEmpty() @IsUUID() examinationId: string;

  @ApiPropertyOptional({ example: 'Uống sau bữa ăn. Tái khám sau 7 ngày.' })
  @IsOptional() @IsString() notes?: string;

  @ApiPropertyOptional({ example: '2026-09-22T10:00:00Z' })
  @IsOptional() @IsString() issuedAt?: string;

  @ApiPropertyOptional({ example: '2026-09-29' })
  @IsOptional() @IsDateString() validUntil?: string;
}

export class UpdatePrescriptionDto extends PartialType(CreatePrescriptionDto) {}
