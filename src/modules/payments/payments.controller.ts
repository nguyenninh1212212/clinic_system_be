import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { AnyAccountJwtGuard, JwtGuard } from 'src/core/guards/jwt.guard';
import type { CommerceActor } from 'src/modules/commerce/commerce-access/commerce-actor.interface';
import { commerceValidation } from 'src/modules/commerce/shared/pipes/commerce-validation.pipe';
import { HttpCode, HttpException } from '@nestjs/common';
import { RefundDto, ZaloPayCallbackDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@Controller('invoices')
@UseGuards(AnyAccountJwtGuard)
@UsePipes(commerceValidation)
export class InvoicePaymentsController {
  constructor(private readonly payments: PaymentsService) {}
  @Post(':id/payments/cash') cash(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payments.cash(actor, id);
  }
  @Post(':id/payments/zalopay') zalopay(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payments.createZaloPay(actor, id);
  }
  @Get(':id/payments') history(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payments.list(actor, id);
  }
  @Post(':id/refunds') refund(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefundDto,
  ) {
    return this.payments.requestRefund(actor, id, dto.reason);
  }
}

@Controller('payments')
@UseGuards(AnyAccountJwtGuard)
@UsePipes(commerceValidation)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}
  @Get(':id/status') status(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payments.findOne(actor, id);
  }
  @Get('refunds/pending') refunds(@CurrentUser() actor: CommerceActor) {
    return this.payments.pendingRefunds(actor);
  }
  @Post('refunds/:id/confirm') refund(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payments.processRefund(actor, id);
  }
}

@Controller('payments/zalopay')
@UsePipes(commerceValidation)
export class ZaloPayCallbackController {
  constructor(private readonly payments: PaymentsService) {}
  @Post('callback')
  @HttpCode(200)
  async callback(@Body() dto: ZaloPayCallbackDto) {
    try {
      return await this.payments.callback(dto.data, dto.mac);
    } catch (error) {
      return {
        return_code:
          error instanceof HttpException && error.getStatus() === 400 ? -1 : 0,
        return_message: 'Callback not accepted',
      };
    }
  }
}
