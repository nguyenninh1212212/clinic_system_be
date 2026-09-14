import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreatePositionDto {
  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  departmentId: number;

  @IsNotEmpty()
  @IsString()
  positionCode: string;

  @IsNotEmpty()
  @IsString()
  positionTitle: string;

  @IsString()
  description: string;

  @IsString()
  level: string;
}

export class UpdatePositionDto {
  @IsOptional()
  @IsString()
  positionCode?: string;

  @IsOptional()
  @IsString()
  positionTitle?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  level?: string;
}
