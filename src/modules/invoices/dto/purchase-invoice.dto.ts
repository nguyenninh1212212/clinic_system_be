import { IsEnum, IsUUID } from 'class-validator';
import { PurchaseChannel } from 'src/core/enums/commom.enum';

export class PurchaseInvoiceDto {
  @IsUUID() prescriptionId: string;
  @IsEnum(PurchaseChannel) purchaseChannel: PurchaseChannel;
}
