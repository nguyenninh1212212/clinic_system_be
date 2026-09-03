import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class JwtPayloadDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  role: string;

  @ApiProperty()
  sessionId: string;

  @ApiProperty()
  email: string;

  @ApiPropertyOptional()
  fullName: string;

  @ApiPropertyOptional()
  department?: {
    departmentCode: string;
  } | null;

  @ApiPropertyOptional()
  position?: {
    positionCode: string;
  } | null;

  @ApiPropertyOptional()
  level?: string | null;

  @ApiProperty()
  iat: number;

  @ApiProperty()
  exp: number;
}

export class RefreshTokenResponseDto {
  @ApiProperty()
  accessToken: string;
}
