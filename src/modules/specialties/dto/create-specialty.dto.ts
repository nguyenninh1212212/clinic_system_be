import { IsDateString, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateSpecialtyDto {
  @ApiProperty({ example: 'Tim mạch' })
  @IsNotEmpty() @IsString() name: string;

  @ApiPropertyOptional({ example: 'Chuyên khoa điều trị các bệnh tim mạch' })
  @IsOptional() @IsString() description?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/heart.svg' })
  @IsOptional() @IsString() iconUrl?: string;
}

export class UpdateSpecialtyDto extends PartialType(CreateSpecialtyDto) {}

export class SpecialtyQueryDto {
  @ApiPropertyOptional({ default: 1 }) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) limit?: number = 10;
  @ApiPropertyOptional() search?: string;
  @ApiPropertyOptional() isActive?: boolean;
}
