import { Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { CreateDoctorDto } from '../../doctors/dto/create-doctor.dto';
import { RegisterDto } from './social-login.dto';

export class MedicalDoctorProfileDto extends OmitType(CreateDoctorDto, [
  'userId',
] as const) {}

export class MedicalRegisterDto extends RegisterDto {
  @ApiPropertyOptional() @IsOptional() @IsString() username?: string;
  @ApiPropertyOptional({ description: 'ID phòng ban' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  departmentId?: number;

  @ApiPropertyOptional({ description: 'ID vị trí công việc' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  positionId?: number;

  @ApiPropertyOptional({
    type: MedicalDoctorProfileDto,
    description: 'Có trường này để tạo bác sĩ; bỏ qua để tạo nhân viên y tế',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => MedicalDoctorProfileDto)
  doctor?: MedicalDoctorProfileDto;
}
