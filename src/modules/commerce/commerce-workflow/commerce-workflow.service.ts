import { WorkflowNotificationsService } from './workflow-notifications.service';
import type { NotificationDto } from '../../notifications/dto/notification.dto';
import { NotificationsService } from '../../notifications/notifications.service';
import { AccountType } from 'src/core/identity/account-type';
import { AccessStatus, PatientAccessLevel } from 'src/core/enums/commom.enum';
import type { CommercePacket } from './commerce-workflow-event.interface';
import { randomUUID } from 'crypto';
import { Invoice } from '../../invoices/entities/invoice.entity';
import { Payment } from '../../payments/entities/payment.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { User } from '../../users/entities/user.entity';
import { UserPatientAccess } from '../../user_patient_access/entities/user-patient-access.entity';
import { StockReservation } from '../../inventory/entities/stock-reservation.entity';
import { PharmacyDispensing } from '../../pharmacy/entities/pharmacy-dispensing.entity';
import { OutboxEvent } from './entities/outbox-event.entity';
import { ConsumedEvent } from './entities/consumed-event.entity';
import {
  PermissionAction,
  ResourceType,
  UserRole,
} from '../../../core/enums/commom.enum';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource, In, IsNull, LessThan, MoreThan, Not } from 'typeorm';
import * as amqp from 'amqplib';
import {
  COMMERCE_EVENTS,
  InvoiceStatus,
} from '../../../core/enums/commom.enum';
import { getRabbitMQUrl } from '../../../core/rabbitmq/rabbitmq.config';
import { enqueue } from './commerce-workflow-outbox.util';
import { PaymentsService } from '../../payments/payments.service';
import { StockReservationsService } from '../../inventory/stock-reservations.service';
import { WebSocketService } from '../../../gateway/websocket/websocket.service';

const EXCHANGE = 'clinic.direct';
const QUEUE = 'clinic.commerce';

@Injectable()
export class CommerceWorkflowService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommerceWorkflowService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private stopped = false;
  private connection?: amqp.ChannelModel;
  private channel?: amqp.ConfirmChannel;
  constructor(
    private readonly db: DataSource,
    private readonly payments: PaymentsService,
    private readonly stock: StockReservationsService,
    private readonly sockets: WebSocketService,
    private readonly notifications: WorkflowNotificationsService,
    private readonly notificationStore: NotificationsService,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), 5000);
    this.timer.unref();
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearInterval(this.timer);
    await this.channel?.close().catch(() => {});
    await this.connection?.close().catch(() => {});
  }
  private async connect() {
    if (this.channel) return this.channel;
    const connection = await amqp.connect(getRabbitMQUrl(), { timeout: 5000 });
    this.connection = connection;
    connection.on('error', () => {
      this.channel = undefined;
    });
    connection.on('close', () => {
      this.channel = undefined;
    });
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => {
      this.channel = undefined;
    });
    await channel.assertExchange(EXCHANGE, 'direct', { durable: true });
    await channel.assertQueue(QUEUE, { durable: true });
    for (const event of COMMERCE_EVENTS)
      await channel.bindQueue(QUEUE, EXCHANGE, event);
    await channel.prefetch(10);
    await channel.consume(
      QUEUE,
      (msg) => {
        if (!msg) return;
        void this.consume(msg.content.toString())
          .then(() => channel.ack(msg))
          .catch(() => {
            // Persistent retries retain the message. Payloads contain IDs, never secrets/clinical data.
            if (this.channel) channel.nack(msg, false, true);
          });
      },
      { noAck: false },
    );
    this.channel = channel;
    return channel;
  }
  async consume(raw: string) {
    const event = JSON.parse(raw) as CommercePacket;
    if (
      !COMMERCE_EVENTS.includes(event.type) ||
      !event.id ||
      !event.payload?.patientId
    )
      throw new Error('Invalid commerce event');
    const inbox: NotificationDto[] = [];
    await this.db.transaction(async (manager) => {
      const inserted = await manager
        .getRepository(ConsumedEvent)
        .createQueryBuilder()
        .insert()
        .values({ consumerName: 'commerce', eventId: event.id })
        .orIgnore()
        .returning(['eventId'])
        .execute();
      const insertedRows: unknown = inserted.raw;
      if (!Array.isArray(insertedRows) || !insertedRows.length) return;
      if (event.type === 'INVOICE.PAID' && event.payload.invoiceId) {
        const invoice = await manager.getRepository(Invoice).findOne({
          where: { id: event.payload.invoiceId },
          lock: { mode: 'pessimistic_write' },
        });
        if (invoice?.status === InvoiceStatus.PAID && invoice.prescriptionId) {
          const id = randomUUID();
          const created = await manager
            .getRepository(PharmacyDispensing)
            .createQueryBuilder()
            .insert()
            .values({
              id,
              invoiceId: invoice.id,
              prescriptionId: invoice.prescriptionId,
              status: 'PENDING',
            })
            .orIgnore()
            .returning(['id'])
            .execute();
          const createdRows: unknown = created.raw;
          if (Array.isArray(createdRows) && createdRows.length)
            await enqueue(manager, 'PHARMACY.DISPENSING_REQUESTED', id, {
              invoiceId: invoice.id,
              patientId: invoice.patientId,
              dispensingId: id,
            });
        }
      }
      inbox.push(...(await this.notifications.create(manager, event)));
    });
    // Persist in Redis only after the business transaction commits, then emit.
    for (const notification of inbox) {
      const saved =
        await this.notificationStore.createNotification(notification);
      await this.sockets.emitToAccount(
        notification.recipientType,
        notification.recipientId,
        'notification',
        saved,
      );
    }
    if (event.type.startsWith('APPOINTMENT.')) return;
    if (!event.payload.patientId) return;
    const payload = { eventId: event.id, ...event.payload };
    const patients = await this.db.getRepository(Patient).find({
      where: {
        id: event.payload.patientId,
        patientAccountId: Not(IsNull()),
        ownershipVerifiedAt: Not(IsNull()),
        isActive: true,
      },
      select: { id: true, patientAccountId: true },
    });
    const grants = await this.db.getRepository(UserPatientAccess).find({
      where: {
        patientId: event.payload.patientId,
        isActive: true,
        status: AccessStatus.ACTIVE,
        accessLevel: PatientAccessLevel.FULL_ACCESS,
        verifiedAt: Not(IsNull()),
        patient: { isActive: true },
      },
      select: { patientAccountId: true },
    });
    const recipients = new Set([
      ...patients.map((patient) => patient.patientAccountId!),
      ...grants.map((grant) => grant.patientAccountId),
    ]);
    for (const id of recipients)
      await this.sockets.emitToAccount(
        AccountType.PATIENT,
        id,
        event.type,
        payload,
      );
    const staffRecipients = new Set<string>();
    if (
      event.type.startsWith('INVOICE.') ||
      event.type.startsWith('PHARMACY.')
    ) {
      const staff = await this.db.getRepository(User).find({
        where: [
          { isActive: true, role: In([UserRole.ADMIN, UserRole.SUPER_ADMIN]) },
          {
            isActive: true,
            permissions: {
              isActive: true,
              resource: ResourceType.INVOICE,
              action: PermissionAction.READ,
            },
          },
        ],
        select: { id: true },
      });
      for (const user of staff) staffRecipients.add(user.id);
    }
    for (const userId of staffRecipients)
      await this.sockets.emitToAccount(
        AccountType.STAFF,
        userId,
        event.type,
        payload,
      );
    if (event.type.startsWith('PHARMACY.')) {
      // Department room is assigned by the server JWT handshake, never by the client.
      await this.sockets.emitToDepartment('PHARMACY', event.type, {
        eventId: event.id,
        invoiceId: event.payload.invoiceId,
        dispensingId: event.payload.dispensingId,
      });
    }
  }
  async publishPending() {
    const channel = await this.connect();
    await this.db.transaction(async (manager) => {
      const repository = manager.getRepository(OutboxEvent);
      const events = await repository.find({
        where: { publishedAt: IsNull() },
        order: { createdAt: 'ASC' },
        take: 20,
        lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
      });
      for (const event of events) {
        await new Promise<void>((resolve, reject) => {
          let returned = false;
          const onReturn = (message: amqp.Message) => {
            if (message.properties.messageId === event.id) returned = true;
          };
          const timeout = setTimeout(() => {
            channel.removeListener('return', onReturn);
            reject(new Error('Publisher confirm timeout'));
          }, 5000);
          channel.on('return', onReturn);
          channel.publish(
            EXCHANGE,
            event.eventType,
            Buffer.from(
              JSON.stringify({
                id: event.id,
                type: event.eventType,
                payload: event.payload,
              }),
            ),
            {
              persistent: true,
              mandatory: true,
              messageId: event.id,
              contentType: 'application/json',
            },
            (error: Error | null) => {
              clearTimeout(timeout);
              channel.removeListener('return', onReturn);
              if (error || returned)
                reject(error ?? new Error('Unroutable commerce event'));
              else resolve();
            },
          );
        });
        await repository.update(event.id, { publishedAt: new Date() });
      }
    });
  }
  async expireReservations() {
    const invoices = await this.db
      .getRepository(Invoice)
      .createQueryBuilder('invoice')
      .innerJoin(
        StockReservation,
        'reservation',
        'reservation.invoiceId = invoice.id',
      )
      .select('invoice.id', 'id')
      .distinct(true)
      .where('invoice.status = :invoiceStatus', {
        invoiceStatus: 'PENDING_PAYMENT',
      })
      .andWhere('reservation.status = :reservationStatus', {
        reservationStatus: 'ACTIVE',
      })
      .andWhere('reservation.expiresAt < :now', { now: new Date() })
      .limit(20)
      .getRawMany<{ id: string }>();
    for (const invoice of invoices)
      await this.db.transaction(async (manager) => {
        const current = await manager.getRepository(Invoice).findOne({
          where: { id: invoice.id },
          lock: { mode: 'pessimistic_write' },
        });
        const expiry = await manager.getRepository(StockReservation).findOne({
          where: { invoiceId: invoice.id, status: 'ACTIVE' },
          order: { expiresAt: 'ASC' },
          select: { id: true, expiresAt: true },
        });
        if (
          current?.status === InvoiceStatus.PENDING_PAYMENT &&
          expiry &&
          expiry.expiresAt.getTime() < Date.now()
        ) {
          await this.stock.release(manager, invoice.id);
          await manager.getRepository(Payment).update(
            {
              invoiceId: invoice.id,
              status: In(['PENDING', 'PROCESSING']),
              expiresAt: LessThan(new Date()),
            },
            { status: 'EXPIRED' },
          );
        }
      });
  }
  async tick() {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      await this.expireReservations();
      // Reconcile even recently expired/cancelled attempts to capture late and duplicate receipts.
      const attempts = await this.db.getRepository(Payment).find({
        where: {
          method: 'ZALOPAY',
          status: Not('SUCCESS'),
          createdAt: MoreThan(new Date(Date.now() - 7 * 24 * 60 * 60_000)),
        },
        select: { id: true },
        order: { updatedAt: 'ASC' },
        take: 10,
      });
      await Promise.allSettled(
        attempts.map(async (attempt: { id: string }) => {
          try {
            await this.payments.reconcile(attempt.id);
          } finally {
            await this.db
              .getRepository(Payment)
              .update(attempt.id, { updatedAt: new Date() });
          }
        }),
      );
      await this.publishPending();
    } catch {
      this.logger.warn(
        'Commerce worker pending retry; financial records and outbox retained',
      );
    } finally {
      this.running = false;
    }
  }
}
