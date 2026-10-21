import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
} from 'class-validator';
import { RegisterDto } from '../../auth/dto/social-login.dto';

export class RegisterPatientAccountDto extends RegisterDto {}
export class UpdatePatientAccountDto extends PartialType(
  PickType(RegisterDto, ['fullName']),
) {}
export class ChangePatientPasswordDto {
  @ApiProperty() @IsString() @IsNotEmpty() oldPassword: string;
  @ApiProperty() @IsString() @MinLength(6) @MaxLength(72) password: string;
}
export class ForgotPatientPasswordDto {
  @ApiProperty() @IsEmail() email: string;
}
export class ResetPatientPasswordDto {
  @ApiProperty() @IsString() @MinLength(32) @MaxLength(256) token: string;
  @ApiProperty() @IsString() @MinLength(6) @MaxLength(72) password: string;
}
