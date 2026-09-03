import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty } from 'class-validator';

export class LoginDto {
  @IsNotEmpty()
  @ApiProperty()
  email: string;
  @IsNotEmpty()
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
