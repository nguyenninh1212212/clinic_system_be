import { Doctor } from '../../doctors/entities/doctor.entity';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import type { CommerceActor } from 'src/modules/commerce/commerce-access/commerce-actor.interface';
import { DataSource } from 'typeorm';
import { CommerceAccessService } from './commerce-access.service';

@Controller('commerce')
@UseGuards(JwtGuard)
export class CommerceAccessController {
  constructor(
    private readonly access: CommerceAccessService,
    private readonly db: DataSource,
  ) {}
  @Get('capabilities') async capabilities(@CurrentUser() actor: CommerceActor) {
    const doctor = await this.db
      .getRepository(Doctor)
      .existsBy({ userId: actor.id });
    const [cash, pharmacyRead, pharmacyWrite, price, refund, invoiceCreate] =
      await Promise.all([
        this.access.allowed(actor, 'CASH_PAYMENT', 'CREATE'),
        this.access.allowed(actor, 'PHARMACY', 'READ'),
        this.access.allowed(actor, 'PHARMACY', 'UPDATE'),
        this.access.allowed(actor, 'MEDICINE_PRICE', 'UPDATE'),
        this.access.allowed(actor, 'REFUND', 'UPDATE'),
        this.access.allowed(actor, 'INVOICE', 'CREATE'),
      ]);
    return {
      cash: cash && !doctor,
      pharmacyRead,
      pharmacyWrite,
      price,
      refund: refund && !doctor,
      invoiceCreate: invoiceCreate && !doctor,
    };
  }
}
