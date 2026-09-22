import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentStatus } from 'src/core/enums/commom.enum';
import { PartialType } from '@nestjs/swagger';

export class CreateAppointmentDto {
  @ApiProperty({ example: 'uuid-patient' })
  @IsNotEmpty() @IsUUID() patientId: string;

  @ApiPropertyOptional({ example: 'uuid-doctor' })
  @IsOptional() @IsUUID() doctorId?: string;

  @ApiProperty({ example: '2026-09-25T08:00:00Z' })
  @IsNotEmpty() @IsString() appointmentDate: string;

  @ApiPropertyOptional({ example: 'Khám tổng quát' })
  @IsOptional() @IsString() notes?: string;
}

export class UpdateAppointmentDto extends PartialType(CreateAppointmentDto) {
  @ApiPropertyOptional({ enum: AppointmentStatus })
  @IsOptional() @IsEnum(AppointmentStatus) status?: AppointmentStatus;
}

export class UpdateAppointmentStatusDto {
  @ApiProperty({ enum: AppointmentStatus })
  @IsNotEmpty() @IsEnum(AppointmentStatus) status: AppointmentStatus;

  @ApiPropertyOptional()
  @IsOptional() @IsString() notes?: string;
}

export class AppointmentQueryDto {
  @ApiPropertyOptional({ default: 1 }) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) limit?: number = 10;
  @ApiPropertyOptional() patientId?: string;
  @ApiPropertyOptional() doctorId?: string;
  @ApiPropertyOptional({ enum: AppointmentStatus }) status?: AppointmentStatus;
  @ApiPropertyOptional({ example: '2026-09-25' }) date?: string;
}
