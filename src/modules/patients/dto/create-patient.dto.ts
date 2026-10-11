import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Gender } from 'src/core/enums/commom.enum';
import { Type } from 'class-transformer';

export class CreatePatientDto {
  @ApiProperty({ example: 'Nguyễn Văn A' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  fullName: string;

  @ApiPropertyOptional({ example: '1990-05-20' })
  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @ApiProperty({ enum: Gender, example: Gender.MALE })
  @IsNotEmpty()
  @IsEnum(Gender)
  gender: Gender;

  @ApiPropertyOptional({ example: '0901234567' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: '123 Lê Lợi, TP.HCM' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'Tiểu đường type 2, tăng huyết áp' })
  @IsOptional()
  @IsString()
  medicalHistory?: string;

  /** CCCD/CMND — định danh quốc gia (hard match khi liên kết tài khoản) */
  @ApiPropertyOptional({ example: '001099012345' })
  @IsOptional()
  @IsString()
  identityNumber?: string;

  /** Mã BHYT — định danh thứ hai (hard match khi liên kết tài khoản) */
  @ApiPropertyOptional({ example: 'GD4680123456789' })
  @IsOptional()
  @IsString()
  insuranceCode?: string;

  /**
   * Email bệnh nhân — dùng để soft match khi bệnh nhân đăng ký tài khoản.
   * Bác sĩ/lễ tân có thể điền để tăng tỉ lệ tự động liên kết sau này.
   */
  @ApiPropertyOptional({ example: 'patient@example.com' })
  @IsOptional()
  @IsString()
  email?: string;
}

export class UpdatePatientDto extends PartialType(CreatePatientDto) {}

export class PatientQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @Type(() => Number)
  limit?: number = 10;

  @ApiPropertyOptional({ description: 'Tìm theo tên, SĐT, CCCD, mã bệnh nhân, mã BHYT' })
  search?: string;

  @ApiPropertyOptional({ description: 'Tìm theo tên, SĐT' })
  phoneNumber?: string;

  @ApiPropertyOptional({ description: 'Tìm theo tên, CCCD' })
  identityNumber?: string;

  @ApiPropertyOptional({ enum: Gender })
  gender?: Gender;
  @ApiPropertyOptional() isActive?: boolean;
  @ApiPropertyOptional() patientCode?: string;
}
