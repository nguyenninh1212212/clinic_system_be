import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PatientAccessLevel,
  PatientRelationship,
} from 'src/core/enums/commom.enum';

export class GrantAccessDto {
  @ApiProperty({ description: 'ID tài khoản bệnh nhân, không phải users.id' })
  @IsUUID()
  patientAccountId: string;
  @ApiProperty() @IsUUID() patientId: string;
  @ApiProperty({ enum: PatientRelationship })
  @IsEnum(PatientRelationship)
  relationship: PatientRelationship;
  @ApiPropertyOptional({
    enum: PatientAccessLevel,
    default: PatientAccessLevel.BOOKING_ONLY,
  })
  @IsOptional()
  @IsEnum(PatientAccessLevel)
  accessLevel?: PatientAccessLevel;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isLegalGuardian?: boolean;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
export class UpdateAccessDto extends PartialType(
  PickType(GrantAccessDto, [
    'relationship',
    'accessLevel',
    'isLegalGuardian',
    'note',
  ]),
) {}
export class IssueProfileVerificationDto extends PickType(GrantAccessDto, [
  'patientAccountId',
  'relationship',
  'accessLevel',
]) {
  @ApiProperty({
    description:
      'Tham chiếu xác minh danh tính/quan hệ tại cơ sở, không ghi giấy tờ nhạy cảm',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  verificationReference: string;
}
export class RedeemProfileVerificationDto {
  @ApiProperty()
  @IsString()
  @MinLength(32)
  @MaxLength(256)
  verificationToken: string;
}
export class MyPatientsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional({ enum: PatientRelationship })
  @IsOptional()
  @IsEnum(PatientRelationship)
  relationship?: PatientRelationship;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isLegalGuardian?: boolean;
}

export class RequestIdentityLinkDto {
  @ApiProperty({
    description: 'Số định danh trên hồ sơ bệnh nhân cần liên kết chính chủ',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  identityNumber: string;
}
export class ConfirmIdentityLinkDto {
  @ApiProperty() @IsUUID() challengeId: string;
  @ApiProperty({
    description: 'OTP 6 chữ số gửi tới điện thoại đã lưu trong hồ sơ',
  })
  @IsString()
  @Matches(/^\d{6}$/)
  otp: string;
}
