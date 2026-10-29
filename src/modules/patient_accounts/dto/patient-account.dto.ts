import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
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
  @ApiProperty() @IsEmail() email: string;
}
export class ResetPatientPasswordDto {
  @ApiProperty() @IsString() @MinLength(32) @MaxLength(256) token: string;
  @ApiProperty() @IsString() @MinLength(6) @MaxLength(72) password: string;
}
