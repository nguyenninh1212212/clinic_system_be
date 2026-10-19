import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsBoolean,
} from 'class-validator';
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { PatientRelationship } from 'src/core/enums/commom.enum';

/** Cấp quyền truy cập hồ sơ bệnh nhân cho một User */
export class GrantAccessDto {
  @ApiProperty({ description: 'ID tài khoản User được cấp quyền' })
  @IsNotEmpty()
  @IsUUID()
  userId: string;

  @ApiProperty({ description: 'ID hồ sơ bệnh nhân' })
  @IsNotEmpty()
  @IsUUID()
  patientId: string;

  @ApiProperty({
    enum: PatientRelationship,
    description: 'Mối quan hệ với bệnh nhân',
  })
  @IsNotEmpty()
  @IsEnum(PatientRelationship)
  relationship: PatientRelationship;
  @ApiPropertyOptional({
    default: false,
    description: 'Là người giám hộ hợp pháp không?',
  })
  @IsOptional()
  @IsBoolean()
  isLegalGuardian?: boolean;

  @ApiPropertyOptional({ description: 'Ghi chú' })
  @IsOptional()
  @IsString()
  note?: string;
}

/** Cập nhật mức quyền hoặc trạng thái */
export class UpdateAccessDto extends PartialType(
  PickType(GrantAccessDto, ['relationship', 'isLegalGuardian', 'note']),
) {}

/** DTO dùng khi người dùng tự tạo hồ sơ người thân và đặt quyền cùng lúc */
export class CreateFamilyPatientDto {
  /** Thông tin hồ sơ người thân */
  fullName: string;
  dateOfBirth?: string;
  gender: string;
  phone?: string;
  address?: string;
  identityNumber?: string;
  insuranceCode?: string;
  email?: string;

  /** Quan hệ của người tạo với người thân */
  @ApiProperty({ enum: PatientRelationship })
  @IsNotEmpty()
  @IsEnum(PatientRelationship)
  relationship: PatientRelationship;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isLegalGuardian?: boolean;
}

/** Query cho danh sách hồ sơ bệnh nhân mà user đang quản lý */
export class MyPatientsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional({ enum: PatientRelationship })
  @IsOptional()
  @IsEnum(PatientRelationship)
  relationship?: PatientRelationship;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isLegalGuardian?: boolean;
}
