import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommerceAccessModule } from '../commerce/commerce-access/commerce-access.module';
import { InventoryModule } from '../inventory/inventory.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { Payment } from './entities/payment.entity';
import { PaymentEvent } from './entities/payment-event.entity';
import { Refund } from './entities/refund.entity';
import { PaymentsService } from './payments.service';
import { ZaloPayProvider } from './providers/zalopay.provider';
import {
  InvoicePaymentsController,
  PaymentsController,
  ZaloPayCallbackController,
} from './payments.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment, PaymentEvent, Refund]),
    CommerceAccessModule,
    InvoicesModule,
    InventoryModule,
  ],
  controllers: [
    InvoicePaymentsController,
    PaymentsController,
    ZaloPayCallbackController,
  ],
  providers: [PaymentsService, ZaloPayProvider],
  exports: [PaymentsService],
})
export class PaymentsModule {}
