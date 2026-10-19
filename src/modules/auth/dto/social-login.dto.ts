import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { AuthProvider } from 'src/core/enums/commom.enum';

export class GoogleLoginDto {
  @ApiProperty({
    description: 'Google ID Token or Access Token obtained from Google Sign-In',
  })
  @IsNotEmpty({ message: 'Token Google không được để trống' })
  @IsString()
  token: string;
}

export class FacebookLoginDto {
  @ApiProperty({
    description: 'Facebook Access Token obtained from Facebook Login',
  })
  @IsNotEmpty({ message: 'Access Token Facebook không được để trống' })
  @IsString()
  accessToken: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsNotEmpty({ message: 'Email không được để trống' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @ApiProperty({ example: 'Password123@' })
  @IsNotEmpty({ message: 'Mật khẩu không được để trống' })
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' })
  password: string;

  @ApiProperty({ example: 'Nguyen Van A' })
  @IsNotEmpty({ message: 'Họ tên không được để trống' })
  @IsString()
  fullName: string;

  @ValidateIf((body: RegisterDto) => body.phone !== undefined || !body.email)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ description: 'Số điện thoại đã đăng ký' })
  phone?: string;
}

export class LinkProviderDto {
  @ApiProperty({ enum: AuthProvider, example: AuthProvider.GOOGLE })
  @IsNotEmpty({ message: 'Provider không được để trống' })
  @IsEnum(AuthProvider, { message: 'Provider không hợp lệ' })
  provider: AuthProvider;

  @ApiProperty({
    description:
      'Token xác thực từ provider (Google token hoặc Facebook accessToken)',
  })
  @IsNotEmpty({ message: 'Token không được để trống' })
  @IsString()
  token: string;
}

export class UnlinkProviderDto {
  @ApiProperty({ enum: AuthProvider, example: AuthProvider.GOOGLE })
  @IsNotEmpty({ message: 'Provider không được để trống' })
  @IsEnum(AuthProvider, { message: 'Provider không hợp lệ' })
  provider: AuthProvider;
}

export class SetPasswordDto {
  @ApiProperty({ example: 'NewPassword123@' })
  @IsNotEmpty({ message: 'Mật khẩu mới không được để trống' })
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' })
  password: string;
}
