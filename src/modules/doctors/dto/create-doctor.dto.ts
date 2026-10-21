import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { DoctorDegree } from 'src/core/enums/commom.enum';

export class CreateDoctorDto {
  @ApiProperty({ example: 'uuid-user' })
  @IsNotEmpty()
  @IsUUID()
  userId: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  specialtyId?: number;

  @ApiProperty({ example: 'BS123456' })
  @IsNotEmpty()
  @IsString()
  licenseNumber: string;

  @ApiPropertyOptional({
    example: 'Bác sĩ chuyên khoa tim mạch với 15 năm kinh nghiệm',
  })
  @IsOptional()
  @IsString()
  bio?: string;

  @ApiProperty({ enum: DoctorDegree, example: DoctorDegree.MD })
  @IsNotEmpty()
  @IsEnum(DoctorDegree)
  degree: DoctorDegree;

  @ApiPropertyOptional({ example: 5, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  yearsOfExperience?: number;
}

export class UpdateDoctorDto extends PartialType(CreateDoctorDto) {}

export class DoctorQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) @Type(() => Number) limit?: number = 10;
  @ApiPropertyOptional() search?: string;
  @ApiPropertyOptional() specialtyId?: number;
  @ApiPropertyOptional({ enum: DoctorDegree }) degree?: DoctorDegree;
  @ApiPropertyOptional() licenseNumber?: string;
  @ApiPropertyOptional() yearsOfExperience?: number;
  @ApiPropertyOptional() isActive?: boolean;
}
