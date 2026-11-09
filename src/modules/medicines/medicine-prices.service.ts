import { Medicine } from './entities/medicine.entity';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';
import { ResourceType } from 'src/core/enums/commom.enum';

@Injectable()
export class MedicinePricesService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CommerceAccessService,
  ) {}

  async update(actor: CommerceActor, id: string, sellingPrice: number) {
    await this.access.require(actor, ResourceType.MEDICINE_PRICE, 'UPDATE');
    const repository = this.db.getRepository(Medicine);
    const result = await repository.update(id, {
      sellingPrice: sellingPrice,
      updatedBy: actor.id,
    });
    if (!result.affected) return [];
    const medicine = await repository.findOne({
      where: { id },
      select: { id: true, sellingPrice: true },
    });
    return medicine
      ? [{ id: medicine.id, selling_price: medicine.sellingPrice }]
      : [];
  }
}
