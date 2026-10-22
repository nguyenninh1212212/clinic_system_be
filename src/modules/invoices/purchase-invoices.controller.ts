import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { AnyAccountJwtGuard, JwtGuard } from 'src/core/guards/jwt.guard';
import type { CommerceActor } from 'src/modules/commerce/commerce-access/commerce-actor.interface';
import { commerceValidation } from 'src/modules/commerce/shared/pipes/commerce-validation.pipe';
import { CommerceQueryDto } from 'src/modules/commerce/shared/dto/commerce-query.dto';
import { PurchaseInvoiceDto } from './dto/purchase-invoice.dto';
import { PurchaseInvoicesService } from './purchase-invoices.service';

@Controller('invoices')
@UseGuards(AnyAccountJwtGuard, JwtGuard)
@UsePipes(commerceValidation)
export class PurchaseInvoicesController {
  constructor(private readonly invoices: PurchaseInvoicesService) {}
  @Post() create(
    @CurrentUser() actor: CommerceActor,
    @Body() dto: PurchaseInvoiceDto,
  ) {
    return this.invoices.create(actor, dto);
  }
  @Get() list(
    @CurrentUser() actor: CommerceActor,
    @Query() query: CommerceQueryDto,
  ) {
    return this.invoices.findAll(actor, query);
  }
  @Get(':id') one(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoices.findOne(actor, id);
  }
  @Get(':id/dispensing') async dispensing(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return (await this.invoices.findOne(actor, id)).dispensing;
  }
  @Post(':id/cancel') cancel(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoices.cancel(actor, id);
  }
}
