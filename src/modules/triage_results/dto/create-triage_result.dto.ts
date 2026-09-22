import { IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { TriageLevel } from 'src/core/enums/commom.enum';

export class CreateTriageResultDto {
  @ApiProperty({ example: 'uuid-appointment' })
  @IsNotEmpty() @IsUUID() appointmentId: string;

  @ApiPropertyOptional({ example: '120/80' })
  @IsOptional() @IsString() bloodPressure?: string;

  @ApiPropertyOptional({ example: 75, description: 'Nhịp tim (nhịp/phút)' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(300) heartRate?: number;

  @ApiPropertyOptional({ example: 37.5, description: 'Nhiệt độ (°C)' })
  @IsOptional() @Type(() => Number) @IsNumber() temperature?: number;

  @ApiPropertyOptional({ example: 65.5, description: 'Cân nặng (kg)' })
  @IsOptional() @Type(() => Number) @IsNumber() weight?: number;

  @ApiPropertyOptional({ example: 170.0, description: 'Chiều cao (cm)' })
  @IsOptional() @Type(() => Number) @IsNumber() height?: number;

  @ApiPropertyOptional({ example: 98, description: '% SpO2' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) spo2?: number;

  @ApiPropertyOptional({ example: 'Ho kéo dài 7 ngày, khó thở nhẹ' })
  @IsOptional() @IsString() chiefComplaint?: string;

  @ApiProperty({ enum: TriageLevel, example: TriageLevel.LEVEL_4 })
  @IsNotEmpty() @IsEnum(TriageLevel) triageLevel: TriageLevel;

  @ApiPropertyOptional()
  @IsOptional() @IsString() notes?: string;
}

export class UpdateTriageResultDto extends PartialType(CreateTriageResultDto) {}
