import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateWorkScheduleWorkerDto {
  @ValidateIf((dto: CreateWorkScheduleWorkerDto) => !dto.userId)
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  permanentAddress?: string;

  @IsOptional()
  @IsString()
  identityNumber?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  defaultHourlyRate?: number;
}

export class CreateWorkScheduleEntryDto {
  @IsNumber()
  @Type(() => Number)
  workerId: number;

  @IsDateString()
  startAt: string;

  @IsDateString()
  endAt: string;

  @IsOptional()
  @IsString()
  workDescription?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateWorkScheduleEntryDto {
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  workerId?: number;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsString()
  workDescription?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
