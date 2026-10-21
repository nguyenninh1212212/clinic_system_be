import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { STAFF_ROLES } from 'src/core/identity/account-type';
import { UserRole } from 'src/core/enums/commom.enum';

export class CreateUserDto {
  @IsNotEmpty()
  @IsString()
  fullName: string;

  @IsNotEmpty()
  @IsString()
  email: string;

  @IsNotEmpty()
  @IsString()
  password: string;

  @IsNotEmpty()
  @IsEnum(UserRole)
  @IsIn(STAFF_ROLES)
  role: UserRole;

  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  departmentId: number;

  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  positionId: number;

  @IsNotEmpty()
  @IsOptional()
  @IsBoolean()
  isActive: boolean;

  @IsOptional()
  @IsString()
  avatar: string;
}
export class UpdateUserDto {
  @IsNotEmpty()
  @IsString()
  fullName: string;

  @IsNotEmpty()
  @IsEnum(UserRole)
  @IsIn(STAFF_ROLES)
  role: UserRole;

  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  departmentId: number;

  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  positionId: number;

  @IsNotEmpty()
  @IsBoolean()
  isActive: boolean;
}
export class UpdateUserPermissionDto {
  @IsNotEmpty()
  @IsArray()
  permissions: number[];
}
export class ChangePasswordDto {
  @IsNotEmpty()
  @IsString()
  password: string;
}
export class ChangePasswordByUserDto {
  @IsNotEmpty()
  @IsString()
  oldPassword: string;
  @IsNotEmpty()
  @IsString()
  password: string;
}
