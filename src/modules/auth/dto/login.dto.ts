import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';

export class LoginDto {
  @ValidateIf((body: LoginDto) => body.email !== undefined || !body.phone)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ description: 'Email hoặc số điện thoại đăng nhập' })
  email?: string;

  @ValidateIf((body: LoginDto) => body.phone !== undefined || !body.email)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ description: 'Số điện thoại đã đăng ký' })
  phone?: string;
  @IsNotEmpty()
  @IsString()
  @ApiProperty()
  password: string;
}
export class LoginResponseDto {
  @ApiProperty()
  accessToken: string;
  @ApiProperty()
  refreshToken: string;
  @ApiProperty()
  user: {
    id: string;
    email: string;
    role: string;
    fullName?: string;
    department?: {
      departmentCode: string;
    } | null;
    position?: {
      positionCode: string;
    } | null;
  };
}
export class LogoutDto {
  @IsNotEmpty()
  @ApiProperty()
  refreshToken: string;
}
