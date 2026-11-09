import { IsInt, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class SellingPriceDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(999999999999) sellingPrice: number;
}
