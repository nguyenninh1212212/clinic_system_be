import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PermissionAction, ResourceType } from 'src/core/enums/commom.enum';

export class CreatePermissionDto {
  @ApiProperty({ example: 'PATIENT_READ' })
  @IsNotEmpty()
  @IsString()
  permissionCode: string;

  @ApiProperty({ example: 'View patients' })
  @IsNotEmpty()
  @IsString()
  permissionName: string;

  @ApiPropertyOptional({ example: 'Allows viewing patient records' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: PermissionAction })
  @IsNotEmpty()
  @IsEnum(PermissionAction)
  action: PermissionAction;

  @ApiProperty({ enum: ResourceType })
  @IsNotEmpty()
  @IsEnum(ResourceType)
  resource: ResourceType;
}
