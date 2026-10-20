import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';

export class LoginDto {
  @ValidateIf((body: LoginDto) => body.identifier !== undefined )
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ description: 'Email hoặc số điện thoại đăng nhập' })
  identifier: string;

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
