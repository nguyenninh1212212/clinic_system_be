import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { commerceRecord } from '../commerce/shared/utils/commerce-record.util';
import {
  InvoiceStatus,
  PurchaseChannel,
  ResourceType,
} from '../../core/enums/commom.enum';
import { enqueue } from '../commerce/commerce-workflow/commerce-workflow-outbox.util';
import { PurchaseInvoicesService } from '../invoices/purchase-invoices.service';
import { StockReservationsService } from '../inventory/stock-reservations.service';
import { ZaloPayProvider } from './providers/zalopay.provider';
import type { Settlement } from './providers/payment-provider';
import {
  validPrescription,
  vietnamDate,
  vnd,
} from '../../utils/commerce.utils';
import { Invoice } from '../invoices/entities/invoice.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import { StockReservation } from '../inventory/entities/stock-reservation.entity';
import { PharmacyDispensing } from '../pharmacy/entities/pharmacy-dispensing.entity';
import { Payment } from './entities/payment.entity';
import { PaymentEvent } from './entities/payment-event.entity';
import { Refund } from './entities/refund.entity';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CommerceAccessService,
    private readonly invoices: PurchaseInvoicesService,
    private readonly stock: StockReservationsService,
    private readonly provider: ZaloPayProvider,
  ) {}

  private async payable(
    manager: EntityManager,
    invoice: Invoice,
  ): Promise<void> {
    if (invoice.status !== InvoiceStatus.PENDING_PAYMENT)
      throw new ConflictException('Hóa đơn không còn chờ thanh toán');
    const prescription = await manager.getRepository(Prescription).findOne({
      where: { id: invoice.prescriptionId! },
      lock: { mode: 'pessimistic_write' },
    });
    validPrescription(prescription);
    if (
      await manager.getRepository(Payment).existsBy({
        invoiceId: invoice.id,
        status: In(['PENDING', 'PROCESSING']),
      })
    )
      throw new ConflictException(
        'Có giao dịch đang xử lý; chờ đối soát trước khi đổi phương thức',
      );
    if (!(await this.stock.refresh(manager, invoice.id)))
      throw new ConflictException('Không đủ tồn kho');
    vnd(invoice.totalAmount);
  }

  async pendingRefunds(actor: CommerceActor) {
    await this.access.require(actor, ResourceType.REFUND, 'UPDATE');
    const repository = this.db.getRepository(Refund);
    const refunds = await repository.find({
      where: { status: Not('SUCCESS') },
      relations: { payment: true },
      select: {
        id: true,
        paymentId: true,
        amount: true,
        reason: true,
        status: true,
        merchantRefundId: true,
        providerRefundId: true,
        confirmedBy: true,
        createdAt: true,
        updatedAt: true,
        payment: { id: true, invoiceId: true, method: true },
      },
      order: { createdAt: 'ASC' },
      take: 100,
    });
    return refunds.map((refund) => ({
      ...commerceRecord(repository, refund),
      invoice_id: refund.payment.invoiceId,
      method: refund.payment.method,
    }));
  }

  async cash(actor: CommerceActor, invoiceId: string) {
    return this.db.transaction(async (manager) => {
      await this.access.require(
        actor,
        ResourceType.CASH_PAYMENT,
        'CREATE',
        manager,
      );
      await this.access.noDoctor(actor, manager);
      const invoice = await this.invoices.lock(manager, invoiceId);
      if (invoice.purchaseChannel !== PurchaseChannel.COUNTER)
        throw new ConflictException('Chỉ thu tiền mặt tại quầy');
      await this.payable(manager, invoice);
      const repository = manager.getRepository(Payment);
      const id = randomUUID();
      await repository.insert({
        id,
        invoiceId,
        method: 'CASH',
        provider: 'CASH',
        status: 'SUCCESS',
        amount: invoice.totalAmount,
        expiresAt: new Date(),
        confirmedBy: actor.id,
        paidAt: new Date(),
      });
      await this.event(manager, id, 'CASH_CONFIRMED', `cash:${id}`, {
        confirmedBy: actor.id,
      });
      await this.paid(manager, invoice);
      return commerceRecord(
        repository,
        await repository.findOneByOrFail({ id }),
      );
    });
  }

  async createZaloPay(actor: CommerceActor, invoiceId: string) {
    this.provider.assertConfigured();
    const { payment, reused } = await this.db.transaction(async (manager) => {
      const invoice = await this.invoices.lock(manager, invoiceId);
      await this.access.invoice(actor, invoice, 'CREATE', manager);
      if (invoice.status !== InvoiceStatus.PENDING_PAYMENT)
        throw new ConflictException('Hóa đơn không còn chờ thanh toán');
      const repository = manager.getRepository(Payment);
      const pending = await repository.findOneBy({
        invoiceId,
        status: In(['PENDING', 'PROCESSING']),
      });
      if (pending?.method === 'ZALOPAY')
        return { payment: pending, reused: true };
      await this.payable(manager, invoice);
      const expiresAt = new Date(Date.now() + 15 * 60_000);
      await manager
        .getRepository(StockReservation)
        .update({ invoiceId, status: 'ACTIVE' }, { expiresAt });
      const id = randomUUID();
      const appTransId = `${vietnamDate().replace(/-/g, '').slice(2)}_${randomUUID().replace(/-/g, '')}`;
      await repository.insert({
        id,
        invoiceId,
        method: 'ZALOPAY',
        provider: 'ZALOPAY',
        status: 'PENDING',
        amount: invoice.totalAmount,
        appTransId,
        expiresAt,
      });
      await this.event(manager, id, 'ORDER_REQUESTED', `create:${id}`, {});
      return {
        payment: await repository.findOneByOrFail({ id }),
        reused: false,
      };
    });
    if (reused)
      return {
        ...commerceRecord(this.db.getRepository(Payment), payment),
        reused: true,
      };
    const result = await this.provider.create(
      payment.appTransId!,
      invoiceId,
      vnd(payment.amount),
      payment.expiresAt,
    );
    await this.db.transaction(async (manager) => {
      await this.invoices.lock(manager, invoiceId);
      const repository = manager.getRepository(Payment);
      await repository.update(payment.id, {
        checkoutUrl: result.order_url ?? null,
      });
      // A callback may have settled the attempt while the HTTP create request was in flight.
      await repository.update(
        { id: payment.id, status: 'PENDING' },
        { status: result.return_code === 1 ? 'PROCESSING' : 'FAILED' },
      );
      await this.event(
        manager,
        payment.id,
        'ORDER_RESPONSE',
        `create-response:${payment.id}`,
        { returnCode: result.return_code },
      );
    });
    return this.findOne(actor, payment.id);
  }

  async list(actor: CommerceActor, invoiceId: string) {
    await this.invoices.findOne(actor, invoiceId);
    const repository = this.db.getRepository(Payment);
    const payments = await repository.find({
      where: { invoiceId },
      order: { createdAt: 'DESC' },
      select: {
        id: true,
        invoiceId: true,
        method: true,
        provider: true,
        status: true,
        amount: true,
        checkoutUrl: true,
        expiresAt: true,
        confirmedBy: true,
        paidAt: true,
        createdAt: true,
      },
    });
    return payments.map((payment) => commerceRecord(repository, payment));
  }

  async findOne(actor: CommerceActor, id: string) {
    const payment = await this.db.getRepository(Payment).findOneBy({ id });
    if (!payment) throw new NotFoundException('Không tìm thấy giao dịch');
    await this.invoices.findOne(actor, payment.invoiceId);
    return {
      id: payment.id,
      invoice_id: payment.invoiceId,
      method: payment.method,
      provider: payment.provider,
      status: payment.status,
      amount: payment.amount,
      checkout_url: payment.checkoutUrl,
      expires_at: payment.expiresAt,
      paid_at: payment.paidAt,
    };
  }

  async callback(data: string, mac: string) {
    const settlement = this.provider.verifyCallback(data, mac);
    try {
      await this.settle(settlement, 'CALLBACK');
    } catch (error) {
      const payment = await this.db.getRepository(Payment).findOne({
        where: { appTransId: settlement.app_trans_id },
        select: { id: true },
      });
      if (payment)
        await this.event(
          this.db.manager,
          payment.id,
          'CALLBACK_REJECTED',
          `rejected:${createHash('sha256').update(data).digest('hex')}`,
          { reason: 'Settlement validation failed' },
        );
      throw error;
    }
    return { return_code: 1, return_message: 'success' };
  }

  async settle(settlement: Settlement, source: string) {
    if (String(settlement.app_id) !== this.provider.appId)
      throw new BadRequestException('Merchant không hợp lệ');
    const known = await this.db
      .getRepository(Payment)
      .findOneBy({ appTransId: settlement.app_trans_id });
    if (!known) throw new BadRequestException('Không tìm thấy giao dịch');
    await this.db.transaction(async (manager) => {
      const invoice = await this.invoices.lock(manager, known.invoiceId);
      const repository = manager.getRepository(Payment);
      const payment = await repository.findOneOrFail({
        where: { id: known.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        payment.method !== 'ZALOPAY' ||
        vnd(payment.amount) !== vnd(settlement.amount) ||
        vnd(invoice.totalAmount) !== vnd(settlement.amount)
      )
        throw new BadRequestException('Số tiền thanh toán không khớp');
      if (payment.status === 'SUCCESS') {
        if (payment.zpTransId !== settlement.zp_trans_id)
          throw new BadRequestException('Mã giao dịch không khớp');
        return;
      }
      await repository.update(payment.id, {
        status: 'SUCCESS',
        zpTransId: settlement.zp_trans_id,
        paidAt: new Date(),
      });
      await this.event(manager, payment.id, source, `settled:${payment.id}`, {
        zpTransId: settlement.zp_trans_id,
        late: payment.expiresAt.getTime() < Date.now(),
      });
      await repository.update(
        {
          invoiceId: invoice.id,
          id: Not(payment.id),
          status: In(['PENDING', 'PROCESSING']),
        },
        { status: 'CANCELLED' },
      );
      const other = await repository.existsBy({
        invoiceId: invoice.id,
        status: 'SUCCESS',
        id: Not(payment.id),
      });
      if (other || invoice.status !== InvoiceStatus.PENDING_PAYMENT) {
        await this.requestRefundRow(
          manager,
          payment.id,
          settlement.amount,
          'Late or duplicate settlement',
        );
        if (invoice.status === InvoiceStatus.CANCELLED)
          await manager
            .getRepository(Invoice)
            .update(invoice.id, { status: InvoiceStatus.REFUND_PENDING });
        return;
      }
      const prescription = await manager.getRepository(Prescription).findOne({
        where: { id: invoice.prescriptionId! },
        lock: { mode: 'pessimistic_write' },
      });
      let valid = true;
      try {
        validPrescription(prescription);
      } catch {
        valid = false;
      }
      if (!valid || !(await this.stock.refresh(manager, invoice.id))) {
        await this.stock.release(manager, invoice.id);
        await manager
          .getRepository(Invoice)
          .update(invoice.id, { status: InvoiceStatus.REFUND_PENDING });
        await this.requestRefundRow(
          manager,
          payment.id,
          settlement.amount,
          'Prescription invalid or stock unavailable after settlement',
        );
        return;
      }
      await this.paid(manager, invoice);
    });
  }

  private async paid(manager: EntityManager, invoice: Invoice) {
    await manager
      .getRepository(Invoice)
      .update(invoice.id, { status: InvoiceStatus.PAID, paidAt: new Date() });
    await enqueue(manager, 'INVOICE.PAID', invoice.id, {
      invoiceId: invoice.id,
      patientId: invoice.patientId,
    });
  }

  private async event(
    manager: EntityManager,
    id: string,
    type: string,
    key: string,
    details: Record<string, unknown>,
  ) {
    await manager
      .getRepository(PaymentEvent)
      .createQueryBuilder()
      .insert()
      .values({
        paymentId: id,
        eventType: type,
        dedupeKey: key,
        details: () => ':details',
      })
      .setParameter('details', JSON.stringify(details))
      .orIgnore()
      .execute();
  }

  async reconcile(id: string): Promise<void> {
    const payment = await this.db.getRepository(Payment).findOneBy({ id });
    if (
      !payment ||
      payment.method !== 'ZALOPAY' ||
      payment.status === 'SUCCESS'
    )
      return;
    const result = await this.provider.query(payment.appTransId!);
    if (result.return_code === 1) {
      if (!result.zp_trans_id || result.amount === undefined)
        throw new BadRequestException('Kết quả ZaloPay thiếu mã hoặc số tiền');
      await this.settle(
        {
          app_id: Number(this.provider.appId),
          app_trans_id: payment.appTransId!,
          zp_trans_id: String(result.zp_trans_id),
          amount: result.amount,
        },
        'QUERY',
      );
    } else if (payment.expiresAt.getTime() < Date.now()) {
      await this.db.transaction(async (manager) => {
        await this.invoices.lock(manager, payment.invoiceId);
        await manager.getRepository(Payment).update(
          { id, status: In(['PENDING', 'PROCESSING']) },
          {
            status:
              result.return_code === 2 && result.is_processing === false
                ? 'FAILED'
                : 'EXPIRED',
          },
        );
      });
    }
  }

  private async requestRefundRow(
    manager: EntityManager,
    paymentId: string,
    amount: number,
    reason: string,
  ) {
    const merchantId = `${vietnamDate().replace(/-/g, '').slice(2)}_${this.provider.appId}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
    await manager
      .getRepository(Refund)
      .createQueryBuilder()
      .insert()
      .values({
        paymentId,
        amount: String(amount),
        reason,
        merchantRefundId: merchantId,
        status: 'PENDING',
      })
      .orIgnore()
      .execute();
  }

  async requestRefund(actor: CommerceActor, invoiceId: string, reason: string) {
    return this.db.transaction(async (manager) => {
      const invoice = await this.invoices.lock(manager, invoiceId);
      await this.access.invoice(actor, invoice, 'CREATE', manager);
      const invoices = manager.getRepository(Invoice);
      if (invoice.status === InvoiceStatus.REFUND_PENDING)
        return commerceRecord(invoices, invoice);
      if (invoice.status !== InvoiceStatus.PAID)
        throw new ConflictException(
          'Hóa đơn chưa thanh toán hoặc đã hoàn tiền',
        );
      const dispensing = await manager
        .getRepository(PharmacyDispensing)
        .findOne({ where: { invoiceId }, lock: { mode: 'pessimistic_write' } });
      if (dispensing?.status === 'DISPENSED')
        throw new ConflictException('Không hoàn tiền cho thuốc đã bàn giao');
      await manager
        .getRepository(PharmacyDispensing)
        .update({ invoiceId }, { status: 'CANCELLED' });
      await this.stock.release(manager, invoiceId);
      const payments = await manager
        .getRepository(Payment)
        .findBy({ invoiceId, status: 'SUCCESS' });
      for (const payment of payments) {
        if (payment.method === 'CASH')
          await manager
            .getRepository(Refund)
            .createQueryBuilder()
            .insert()
            .values({
              paymentId: payment.id,
              amount: payment.amount,
              reason,
              merchantRefundId: randomUUID(),
              status: 'PENDING',
            })
            .orIgnore()
            .execute();
        else
          await this.requestRefundRow(
            manager,
            payment.id,
            vnd(payment.amount),
            reason,
          );
      }
      await invoices.update(invoiceId, {
        status: InvoiceStatus.REFUND_PENDING,
      });
      return commerceRecord(
        invoices,
        await invoices.findOneByOrFail({ id: invoiceId }),
      );
    });
  }

  async processRefund(actor: CommerceActor, id: string) {
    await this.access.require(actor, ResourceType.REFUND, 'UPDATE');
    await this.access.noDoctor(actor);
    const repository = this.db.getRepository(Refund);
    const refund = await repository.findOne({
      where: { id },
      relations: { payment: true },
    });
    if (!refund)
      throw new NotFoundException('Không tìm thấy yêu cầu hoàn tiền');
    if (refund.status === 'SUCCESS')
      return {
        ...commerceRecord(repository, refund),
        method: refund.payment.method,
        zp_trans_id: refund.payment.zpTransId,
        invoice_id: refund.payment.invoiceId,
      };
    let success = refund.payment.method === 'CASH';
    if (!success) {
      // Claim atomically before external I/O; ambiguous retries query the same merchant refund ID.
      const claimed = await repository.update(
        { id, status: 'PENDING' },
        { status: 'PROCESSING' },
      );
      const result = claimed.affected
        ? await this.provider.refund(
            refund.merchantRefundId,
            refund.payment.zpTransId!,
            vnd(refund.amount),
          )
        : await this.provider.queryRefund(refund.merchantRefundId);
      success = result.return_code === 1;
    }
    if (success)
      await this.db.transaction(async (manager) => {
        const invoice = await this.invoices.lock(
          manager,
          refund.payment.invoiceId,
        );
        const refunds = manager.getRepository(Refund);
        await refunds.update(id, { status: 'SUCCESS', confirmedBy: actor.id });
        const pending = await refunds.exists({
          where: { payment: { invoiceId: invoice.id }, status: Not('SUCCESS') },
        });
        if (invoice.status === InvoiceStatus.REFUND_PENDING && !pending)
          await manager
            .getRepository(Invoice)
            .update(invoice.id, { status: InvoiceStatus.REFUNDED });
      });
    return { id, status: success ? 'SUCCESS' : 'PROCESSING' };
  }
}
