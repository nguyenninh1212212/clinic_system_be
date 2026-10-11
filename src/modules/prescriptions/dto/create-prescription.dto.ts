import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { PharmacyPrescriptionStatus } from 'src/core/enums/commom.enum';
import { BaseQuery } from 'src/modules/base/base.query';

export class CreatePrescriptionDto {
  @ApiProperty({ example: 'uuid-examination' })
  @IsNotEmpty()
  @IsUUID()
  examinationId: string;

  @ApiPropertyOptional({ example: 'Uống sau bữa ăn. Tái khám sau 7 ngày.' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: '2026-09-22T10:00:00Z' })
  @IsOptional()
  @IsString()
  issuedAt?: string;

  @ApiPropertyOptional({ example: '2026-09-29' })
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiPropertyOptional({ example: PharmacyPrescriptionStatus.READY })
  @IsEnum(PharmacyPrescriptionStatus)
  pharmacyStatus?: PharmacyPrescriptionStatus;
}

export class UpdatePrescriptionDto extends PartialType(CreatePrescriptionDto) { }
export class QueryPrescriptionDto extends BaseQuery {
  @IsEnum(PharmacyPrescriptionStatus)
  pharmacyStatus?: PharmacyPrescriptionStatus;
  @IsOptional()
  @IsString()
  issuedAt?: string;
  @IsOptional() @IsUUID() examinationId?: string;
  @IsOptional() @IsDateString() validUntil?: string;
  @IsOptional() @IsUUID() patientId?: string;

}
