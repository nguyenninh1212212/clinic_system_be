import {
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
import { JwtGuard } from 'src/core/guards/jwt.guard';
import type { CommerceActor } from 'src/modules/commerce/commerce-access/commerce-actor.interface';
import { commerceValidation } from 'src/modules/commerce/shared/pipes/commerce-validation.pipe';
import { CommerceQueryDto } from 'src/modules/commerce/shared/dto/commerce-query.dto';
import { PharmacyService } from './pharmacy.service';

@Controller('pharmacy/dispensings')
@UseGuards(JwtGuard)
@UsePipes(commerceValidation)
export class PharmacyController {
  constructor(private readonly pharmacy: PharmacyService) {}
  @Get() list(
    @CurrentUser() actor: CommerceActor,
    @Query() query: CommerceQueryDto,
  ) {
    return this.pharmacy.list(actor, query);
  }
  @Post(':id/prepare') prepare(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pharmacy.move(actor, id, 'PREPARING');
  }
  @Post(':id/ready') ready(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pharmacy.move(actor, id, 'READY');
  }
  @Post(':id/complete') complete(
    @CurrentUser() actor: CommerceActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pharmacy.move(actor, id, 'DISPENSED');
  }
}
