import {
  IsArray,
  ArrayUnique,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { STAFF_ROLES } from 'src/core/identity/account-type';
import { StaffCategory, UserRole } from 'src/core/enums/commom.enum';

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

  @IsOptional()
  @IsEnum(StaffCategory)
  staffCategory?: StaffCategory;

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

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Type(() => Number)
  permissions?: number[];
}
export class UpdateUserDto {
  @IsNotEmpty()
  @IsString()
  fullName: string;

  @IsNotEmpty()
  @IsEnum(UserRole)
  @IsIn(STAFF_ROLES)
  role: UserRole;

  @IsOptional()
  @IsEnum(StaffCategory)
  staffCategory?: StaffCategory;

  @IsNotEmpty()
  @IsNumber()
  @Type(() => Number)
  positionId: number;

  @IsNotEmpty()
  @IsBoolean()
  isActive: boolean;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Type(() => Number)
  permissions?: number[];
}
export class UpdateUserPermissionDto {
  @IsNotEmpty()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Type(() => Number)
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
