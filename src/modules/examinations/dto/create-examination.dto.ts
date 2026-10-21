import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { BaseQuery } from 'src/modules/base/base.query';

export class CreateExaminationDto {
  @ApiProperty({ example: 'uuid-appointment' })
  @IsNotEmpty()
  @IsUUID()
  appointmentId: string;

  @ApiProperty({ example: 'uuid-doctor' })
  @IsNotEmpty()
  @IsUUID()
  doctorId: string;

  @ApiPropertyOptional({ example: 'Viêm phổi cộng đồng' })
  @IsOptional()
  @IsString()
  diagnosis?: string;

  @ApiPropertyOptional({ example: 'Bệnh nhân ho kéo dài 7 ngày, sốt 38.5°C' })
  @IsOptional()
  @IsString()
  clinicalNotes?: string;

  @ApiPropertyOptional({ example: 'J18.9' })
  @IsOptional()
  @IsString()
  icd10Code?: string;

  @ApiPropertyOptional({ example: '2026-10-05' })
  @IsOptional()
  @IsDateString()
  followUpDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  examinedAt?: string;
}

export class UpdateExaminationDto extends PartialType(CreateExaminationDto) {}
export class QueryExaminationDto extends BaseQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID() patientId?: string;
  @IsOptional()
  @IsString()
  isExist?: string;

  @IsOptional()
  @IsUUID()
  doctorId: string;
  @IsOptional() @IsUUID() appointmentId?: string;
  @IsOptional() @IsString() icd10Code?: string;
  @IsOptional() @IsString() diagnosis?: string;
  @IsOptional() @IsDateString() dateFrom?: string;
  @IsOptional() @IsDateString() dateTo?: string;
}
