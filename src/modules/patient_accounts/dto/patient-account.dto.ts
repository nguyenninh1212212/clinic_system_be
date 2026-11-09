import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
  IsUUID,
  Matches,
} from 'class-validator';
export class RegisterPatientAccountDto {
  @ApiProperty({ example: 'Nguyen Van A' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ example: '0901234567' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  phone: string;

  @ApiPropertyOptional({ example: 'user@example.com', nullable: true })
  @IsOptional()
  @IsEmail()
  email?: string | null;

  @ApiProperty({ example: 'Password123@' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(72)
  password: string;
}

export class UpdatePatientAccountDto {
  @ApiPropertyOptional({ example: 'Nguyen Van A' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  fullName?: string;

  @ApiPropertyOptional({ example: '0901234567' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: 'user@example.com', nullable: true })
  @IsOptional()
  @IsEmail()
  email?: string | null;
}
export class ChangePatientPasswordDto {
  @ApiProperty() @IsString() @IsNotEmpty() oldPassword: string;
  @ApiProperty() @IsString() @MinLength(6) @MaxLength(72) password: string;
}
export class ForgotPatientPasswordDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(32) phone: string;
}
export class SocialPhoneRequestDto {
  @ApiProperty() @IsString() @Matches(/^[a-f0-9]{64}$/) intent: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(32) phone: string;
}
export class SocialPhoneCompleteDto {
  @ApiProperty() @IsString() @Matches(/^[a-f0-9]{64}$/) intent: string;
  @ApiProperty() @IsString() @Matches(/^\d{6}$/) otp: string;
}
export class ResetPatientPasswordDto {
  @ApiProperty() @IsUUID('4') challengeId: string;
  @ApiProperty() @IsString() @Matches(/^\d{6}$/) otp: string;
  @ApiProperty() @IsString() @MinLength(6) @MaxLength(72) password: string;
}
