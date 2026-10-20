import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class ZaloPayCallbackDto {
  @IsString() @IsNotEmpty() @MaxLength(65536) data: string;
  @IsString() @IsNotEmpty() @MaxLength(128) mac: string;
  @IsOptional() @IsInt() type?: number;
}
export class RefundDto {
  @IsString() @IsNotEmpty() @MaxLength(500) reason: string;
}
