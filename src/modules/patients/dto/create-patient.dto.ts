import {
  IsEnum,
  IsUUID,
  MinLength,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Gender, PatientRelationship } from 'src/core/enums/commom.enum';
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

  @ApiPropertyOptional({ example: '001099012345' })
  @IsOptional()
  @IsString()
  identityNumber?: string;

  @ApiPropertyOptional({ example: 'GD4680123456789' })
  @IsOptional()
  @IsString()
  insuranceCode?: string;

  @ApiPropertyOptional({ example: 'patient@example.com' })
  @IsOptional()
  @IsString()
  email?: string;
}

export class UpdatePatientDto extends PartialType(CreatePatientDto) {}

export class PatientQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @Type(() => Number)
  @IsOptional()
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Tìm theo tên, SĐT, CCCD, mã bệnh nhân, mã BHYT',
  })
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ description: 'Tìm theo tên, SĐT' })
  @IsOptional()
  phoneNumber?: string;

  @ApiPropertyOptional({ description: 'Tìm theo tên, CCCD' })
  @IsOptional()
  identityNumber?: string;

  @ApiPropertyOptional({ enum: Gender })
  @IsOptional()
  gender?: Gender;
  @ApiPropertyOptional() @IsOptional() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() patientCode?: string;
}

export class VerifyProfileRequestDto {
  @ApiProperty() @IsUUID() patientId: string;
  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  verificationReference: string;
}

export class RequestFamilyProfileDto extends CreatePatientDto {
  @ApiPropertyOptional({ enum: PatientRelationship })
  @IsOptional()
  @IsEnum(PatientRelationship)
  relationship?: PatientRelationship;
}
