import { InvoiceStatus, ResourceType } from '../../core/enums/commom.enum';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { commerceRecord } from '../commerce/shared/utils/commerce-record.util';
import { PurchaseInvoicesService } from '../invoices/purchase-invoices.service';
import { StockReservationsService } from '../inventory/stock-reservations.service';
import { enqueue } from '../commerce/commerce-workflow/commerce-workflow-outbox.util';
import { transition, validPrescription } from '../../utils/commerce.utils';
import { CommerceQueryDto } from '../commerce/shared/dto/commerce-query.dto';
import { PharmacyDispensing } from './entities/pharmacy-dispensing.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';
import { InjectRepository } from '@nestjs/typeorm';

@Injectable()
export class PharmacyService {
  constructor(
    @InjectRepository(PharmacyDispensing)
    private readonly PharmacyDispensingRepo: Repository<PharmacyDispensing>,
    private readonly access: CommerceAccessService,
    private readonly invoices: PurchaseInvoicesService,
    private readonly stock: StockReservationsService,
    private readonly dataSource: DataSource,
  ) {}
  async list(actor: CommerceActor, query: CommerceQueryDto) {
    await this.access.require(actor, ResourceType.PHARMACY, 'READ');
    const repository = this.PharmacyDispensingRepo;
    const dispensings = await repository.find({
      relations: { invoice: { items: true } },
      relationLoadStrategy: 'query',
      order: { createdAt: 'DESC' },
      take: query.limit,
      skip: (query.page - 1) * query.limit,
    });
    return dispensings.map((dispensing) => ({
      ...commerceRecord(repository, dispensing),
      invoice_number: dispensing.invoice.invoiceNumber,
      buyer_name: dispensing.invoice.buyerName,
      items: dispensing.invoice.items.length
        ? dispensing.invoice.items.map((item) => ({
            medicineId: item.medicineId,
            name: item.description,
            quantity: Number(item.quantity),
          }))
        : null,
    }));
  }
  async move(
    actor: CommerceActor,
    id: string,
    target: 'PREPARING' | 'READY' | 'DISPENSED',
  ) {
    await this.access.require(actor, ResourceType.PHARMACY, 'UPDATE');
    const known = await this.PharmacyDispensingRepo.findOne({
      where: { id },
      select: { id: true, invoiceId: true },
    });
    if (!known) throw new NotFoundException('Không tìm thấy yêu cầu cấp phát');
    return this.dataSource.transaction(async (manager) => {
      const invoice = await this.invoices.lock(manager, known.invoiceId);
      const prescription = await manager.getRepository(Prescription).findOne({
        where: { id: invoice.prescriptionId! },
        lock: { mode: 'pessimistic_write' },
      });
      const repository = manager.getRepository(PharmacyDispensing);
      const dispensing = await repository.findOneOrFail({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (dispensing.status === target)
        return commerceRecord(repository, dispensing);
      if (invoice.status !== InvoiceStatus.PAID)
        throw new ConflictException('Chỉ cấp phát hóa đơn đã thanh toán');
      validPrescription(prescription);
      transition('dispensing', dispensing.status, target);
      if (target === 'DISPENSED') await this.stock.consume(manager, invoice.id);
      await repository.update(id, {
        status: target,
        ...(target === 'READY'
          ? { preparedBy: actor.id, preparedAt: new Date() }
          : {}),
        ...(target === 'DISPENSED'
          ? { dispensedBy: actor.id, dispensedAt: new Date() }
          : {}),
      });
      if (target !== 'PREPARING')
        await enqueue(
          manager,
          target === 'READY'
            ? 'PHARMACY.DISPENSING_READY'
            : 'PHARMACY.DISPENSING_COMPLETED',
          id,
          {
            invoiceId: invoice.id,
            patientId: invoice.patientId,
            dispensingId: id,
          },
        );
      return commerceRecord(
        repository,
        await repository.findOneByOrFail({ id }),
      );
    });
  }
}
