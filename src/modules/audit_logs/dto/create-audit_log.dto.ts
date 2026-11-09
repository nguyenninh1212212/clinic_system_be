import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { AuditAction } from '../entities/audit_log.entity';

export class CreateAuditLogDto {
  @ApiPropertyOptional() @IsOptional() @IsString() patientAccountId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() userId?: string;
  @ApiProperty({ enum: AuditAction })
  @IsNotEmpty()
  @IsEnum(AuditAction)
  action: AuditAction;
  @ApiProperty({ example: 'users' })
  @IsNotEmpty()
  @IsString()
  entityName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() entityId?: any;
  @ApiPropertyOptional() @IsOptional() oldValue?: Record<string, any>;
  @ApiPropertyOptional() @IsOptional() newValue?: Record<string, any>;
  @ApiPropertyOptional() @IsOptional() @IsString() ipAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() userAgent?: string;
}

export class AuditLogQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) page?: number = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) limit?: number = 20;
  @ApiPropertyOptional() userId?: string;
  @ApiPropertyOptional() patientAccountId?: string;
  @ApiPropertyOptional({ enum: AuditAction }) action?: AuditAction;
  @ApiPropertyOptional() entityName?: string;
  @ApiPropertyOptional() entityId?: string;
  @ApiPropertyOptional() dateFrom?: string;
  @ApiPropertyOptional() dateTo?: string;
}
