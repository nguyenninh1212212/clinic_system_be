import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsInt,
  Min,
  Max,
  IsArray,
  ValidateNested,
} from 'class-validator';
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  OmitType,
} from '@nestjs/swagger';
import { PharmacyPrescriptionStatus } from 'src/core/enums/commom.enum';
import { PrescriptionStatus } from '../../../core/enums/commom.enum';
import { BaseQuery } from 'src/modules/base/base.query';
import { Type } from 'class-transformer';
import { CreatePrescriptionItemDto } from '../../prescription_items/dto/create-prescription_item.dto';

export class PrescriptionDraftItemDto extends OmitType(
  CreatePrescriptionItemDto,
  ['prescriptionId'] as const,
) {}

export class CreatePrescriptionDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrescriptionDraftItemDto)
  items?: PrescriptionDraftItemDto[];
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
  @IsOptional()
  @IsEnum(PharmacyPrescriptionStatus)
  pharmacyStatus?: PharmacyPrescriptionStatus;
}

export class UpdatePrescriptionDto extends PartialType(
  OmitType(CreatePrescriptionDto, ['items'] as const),
) {}
export class QueryPrescriptionDto extends BaseQuery {
  @IsOptional()
  @IsEnum(PrescriptionStatus)
  status?: PrescriptionStatus;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  declare page: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  declare limit: number;
  @IsOptional()
  @IsEnum(PharmacyPrescriptionStatus)
  pharmacyStatus?: PharmacyPrescriptionStatus;
  @IsOptional()
  @IsString()
  issuedAt?: string;
  @IsOptional() @IsUUID() examinationId?: string;
  @IsOptional() @IsDateString() validUntil?: string;
  @IsOptional() @IsUUID() patientId?: string;
}
