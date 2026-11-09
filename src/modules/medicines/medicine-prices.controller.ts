import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import type { CommerceActor } from 'src/modules/commerce/commerce-access/commerce-actor.interface';
import { commerceValidation } from 'src/modules/commerce/shared/pipes/commerce-validation.pipe';
import { Patch } from '@nestjs/common';
import { SellingPriceDto } from './dto/selling-price.dto';
import { MedicinePricesService } from './medicine-prices.service';

@Controller('medicines')
@UseGuards(JwtGuard)
@UsePipes(commerceValidation)
export class MedicinePricesController {
  constructor(private readonly prices: MedicinePricesService) {}
  @Patch(':id/selling-price') price(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SellingPriceDto,
  ) {
    return this.prices.update(actor, id, dto.sellingPrice);
  }
}
