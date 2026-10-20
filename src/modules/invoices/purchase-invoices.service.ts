import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  ILike,
  In,
  Not,
} from 'typeorm';
import { InvoiceItemType } from '../../core/enums/commom.enum';
import { InvoiceStatus, PurchaseChannel } from '../../core/enums/commom.enum';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { CommerceQueryDto } from '../commerce/shared/dto/commerce-query.dto';
import { commerceRecord } from '../commerce/shared/utils/commerce-record.util';
import { enqueue } from '../commerce/commerce-workflow/commerce-workflow-outbox.util';
import { validPrescription, vnd } from '../../utils/commerce.utils';
import { PurchaseInvoiceDto } from './dto/purchase-invoice.dto';
import { StockReservationsService } from '../inventory/stock-reservations.service';
import { Invoice } from './entities/invoice.entity';
import { InvoiceItem } from './entities/invoice-item.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import { PrescriptionItem } from '../prescription_items/entities/prescription_item.entity';
import { Patient } from '../patients/entities/patient.entity';
import { UserPatientAccess } from '../user_patient_access/entities/user-patient-access.entity';
import { PharmacyDispensing } from '../pharmacy/entities/pharmacy-dispensing.entity';
import { Payment } from '../payments/entities/payment.entity';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';

@Injectable()
export class PurchaseInvoicesService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CommerceAccessService,
    private readonly stock: StockReservationsService,
  ) {}

  async lock(manager: EntityManager, id: string): Promise<Invoice> {
    const invoice = await manager.getRepository(Invoice).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!invoice) throw new NotFoundException('Không tìm thấy hóa đơn');
    if (!invoice.prescriptionId || !invoice.status)
      throw new ConflictException(
        'Hóa đơn lịch sử cần đối soát trước khi thanh toán',
      );
    return invoice;
  }

  async create(actor: CommerceActor, dto: PurchaseInvoiceDto) {
    return this.db.transaction(async (manager) => {
      const prescription = await manager.getRepository(Prescription).findOne({
        where: { id: dto.prescriptionId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!prescription)
        throw new NotFoundException('Không tìm thấy đơn thuốc');
      validPrescription(prescription);
      const patient = await manager.getRepository(Patient).findOne({
        where: {
          appointments: { examination: { id: prescription.examinationId } },
        },
        select: { id: true, fullName: true, phone: true },
      });
      if (!patient) throw new NotFoundException('Không tìm thấy bệnh nhân');
      if (
        dto.purchaseChannel === PurchaseChannel.COUNTER &&
        (await this.access.allowed(actor, 'INVOICE', 'CREATE', manager))
      ) {
        await this.access.noDoctor(actor, manager);
      } else await this.access.patient(actor, patient.id, manager);
      const invoices = manager.getRepository(Invoice);
      const existing = await invoices.findOne({
        where: {
          prescriptionId: dto.prescriptionId,
          status: Not(InvoiceStatus.CANCELLED),
        },
        order: { createdAt: 'DESC' },
      });
      if (existing) return commerceRecord(invoices, existing);
      const items = await manager.getRepository(PrescriptionItem).find({
        where: { prescriptionId: dto.prescriptionId },
        relations: { medicine: true },
        relationLoadStrategy: 'query',
        order: { medicineId: 'ASC', id: 'ASC' },
      });
      if (!items.length)
        throw new BadRequestException('Đơn thuốc chưa có thuốc');
      let total = 0;
      const snapshots = items.map((item) => {
        if (
          !item.medicine?.isActive ||
          !Number.isSafeInteger(item.quantity) ||
          item.quantity <= 0
        )
          throw new ConflictException('Thuốc hoặc số lượng không hợp lệ');
        const price = vnd(item.medicine.sellingPrice);
        const lineTotal = vnd(price * item.quantity);
        total = vnd(total + lineTotal);
        return { item, price, lineTotal };
      });
      const id = randomUUID();
      await invoices.insert({
        id,
        invoiceNumber: `INV-${id}`,
        buyerName: patient.fullName,
        buyerPhone: patient.phone,
        patientId: patient.id,
        prescriptionId: dto.prescriptionId,
        purchaseChannel: dto.purchaseChannel,
        status: InvoiceStatus.PENDING_PAYMENT,
        subtotal: String(total),
        totalAmount: String(total),
        createdBy: actor.id,
        updatedBy: actor.id,
      });
      await manager.getRepository(InvoiceItem).insert(
        snapshots.map(({ item, price, lineTotal }) => ({
          invoiceId: id,
          prescriptionItemId: item.id,
          medicineId: item.medicineId,
          itemType: InvoiceItemType.MEDICINE,
          description: item.medicine.name,
          quantity: String(item.quantity),
          unitPrice: String(price),
          lineTotal: String(lineTotal),
        })),
      );
      await this.stock.reserve(manager, id, new Date(Date.now() + 15 * 60_000));
      await enqueue(manager, 'INVOICE.CREATED', id, {
        invoiceId: id,
        patientId: patient.id,
      });
      return commerceRecord(invoices, await invoices.findOneByOrFail({ id }));
    });
  }

  async findAll(actor: CommerceActor, query: CommerceQueryDto) {
    const staff = await this.access.allowed(actor, 'INVOICE', 'READ');
    const filters: FindOptionsWhere<Invoice> = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    };
    let scopes: FindOptionsWhere<Invoice>[] = [filters];
    if (!staff) {
      const owned = await this.db
        .getRepository(Patient)
        .find({ where: { userId: actor.id }, select: { id: true } });
      const shared = await this.db.getRepository(UserPatientAccess).find({
        where: { userId: actor.id, isActive: true },
        select: { patientId: true },
      });
      const ids = [
        ...new Set([
          ...owned.map((p) => p.id),
          ...shared.map((a) => a.patientId),
        ]),
      ];
      scopes = [
        {
          ...filters,
          patientId: In(
            query.patientId ? ids.filter((id) => id === query.patientId) : ids,
          ),
        },
      ];
    }
    const where = query.search
      ? scopes.flatMap((scope) => [
          { ...scope, invoiceNumber: ILike(`%${query.search}%`) },
          { ...scope, buyerName: ILike(`%${query.search}%`) },
        ])
      : scopes;
    const repository = this.db.getRepository(Invoice);
    const [data, total] = await repository.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      take: query.limit,
      skip: (query.page - 1) * query.limit,
    });
    return {
      data: data.map((invoice) => commerceRecord(repository, invoice)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(actor: CommerceActor, id: string) {
    const repository = this.db.getRepository(Invoice);
    const invoice = await repository.findOneBy({ id });
    await this.access.invoice(actor, invoice);
    const itemRepository = this.db.getRepository(InvoiceItem);
    const items = await itemRepository.find({
      where: { invoiceId: id },
      order: { id: 'ASC' },
    });
    const dispensingRepository = this.db.getRepository(PharmacyDispensing);
    const dispensing = await dispensingRepository.findOneBy({ invoiceId: id });
    return {
      ...commerceRecord(repository, invoice!),
      items: items.map((item) => commerceRecord(itemRepository, item)),
      dispensing: dispensing
        ? commerceRecord(dispensingRepository, dispensing)
        : null,
    };
  }

  async cancel(actor: CommerceActor, id: string) {
    return this.db.transaction(async (manager) => {
      const invoice = await this.lock(manager, id);
      await this.access.invoice(actor, invoice, 'CREATE', manager);
      const repository = manager.getRepository(Invoice);
      if (invoice.status === InvoiceStatus.CANCELLED)
        return commerceRecord(repository, invoice);
      if (invoice.status !== InvoiceStatus.PENDING_PAYMENT)
        throw new ConflictException(
          'Hóa đơn đã thanh toán phải yêu cầu hoàn tiền',
        );
      await manager
        .getRepository(Payment)
        .update(
          { invoiceId: id, status: In(['PENDING', 'PROCESSING']) },
          { status: 'CANCELLED' },
        );
      await this.stock.release(manager, id);
      await repository.update(id, {
        status: InvoiceStatus.CANCELLED,
        cancelledAt: new Date(),
      });
      await enqueue(manager, 'INVOICE.CANCELLED', id, {
        invoiceId: id,
        patientId: invoice.patientId,
      });
      return commerceRecord(
        repository,
        await repository.findOneByOrFail({ id }),
      );
    });
  }
}
