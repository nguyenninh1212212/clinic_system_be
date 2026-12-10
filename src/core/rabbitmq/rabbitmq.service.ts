import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as amqplib from 'amqplib';
import { getRabbitMQUrl } from './rabbitmq.config';
import {
  RABBITMQ_EXCHANGES,
  RABBITMQ_QUEUE_BY_ROUTING_KEY,
  RABBITMQ_QUEUES,
  RABBITMQ_ROUTING_KEYS,
} from './rabbitmq.constants';

const REPLY_QUEUE = 'amq.rabbitmq.reply-to';
const DEFAULT_RPC_TIMEOUT_MS = 30_000;

interface NestJsRmqPacket {
  pattern: string;
  data: unknown;
  id?: string;
}

interface NestJsRmqResponse {
  response?: unknown;
  err?: string;
  isDisposed?: boolean;
}

@Injectable()
export class RabbitMQService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMQService.name);
  private connection: amqplib.ChannelModel | null = null;
  private channel: amqplib.ConfirmChannel | null = null;
  private isConnected = false;
  private readonly pendingRpc = new Map<
    string,
    {
      resolve: (value: unknown) => void;
      reject: (reason: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();

  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.disconnect();
  }

  private async connect(): Promise<void> {
    const url = getRabbitMQUrl();
    try {
      this.connection = await amqplib.connect(url);
      this.channel = await this.connection.createConfirmChannel();

      this.connection.on('error', (err) => {
        this.logger.error(`RabbitMQ connection error: ${err.message}`);
        this.isConnected = false;
      });
      this.connection.on('close', () => {
        this.logger.warn('RabbitMQ connection closed');
        this.isConnected = false;
      });

      await this.setupTopology();
      await this.setupReplyConsumer();
      this.isConnected = true;
      this.logger.log('✓ RabbitMQ connected & topology initialized');
    } catch (error: any) {
      this.logger.error(
        `✗ RabbitMQ connection failed: ${(error as { message: string }).message}`,
      );
    }
  }

  private async disconnect(): Promise<void> {
    for (const [correlationId, pending] of this.pendingRpc) {
      clearTimeout(pending.timer);
      pending.reject(new Error('RabbitMQ disconnected'));
      this.pendingRpc.delete(correlationId);
    }

    try {
      await this.channel?.close();
      await this.connection?.close();
      this.logger.log('RabbitMQ disconnected gracefully');
    } catch (error: any) {
      this.logger.error(
        `Error disconnecting RabbitMQ: ${(error as { message: string }).message}`,
      );
    }
  }

  private async setupReplyConsumer(): Promise<void> {
    if (!this.channel) return;

    await this.channel.consume(
      REPLY_QUEUE,
      (msg) => {
        if (!msg) return;

        const correlationId = msg.properties.correlationId as string;
        const pending = correlationId
          ? this.pendingRpc.get(correlationId)
          : undefined;
        if (!pending) return;

        try {
          const body = JSON.parse(msg.content.toString()) as NestJsRmqResponse;
          if (body.err) {
            pending.reject(new Error(body.err));
          } else {
            pending.resolve(body.response);
          }
        } catch (error: any) {
          pending.reject(
            new Error(
              `Invalid RPC response: ${(error as { message: string }).message}`,
            ),
          );
        } finally {
          clearTimeout(pending.timer);
          this.pendingRpc.delete(correlationId);
        }
      },
      { noAck: true },
    );
  }

  private async setupTopology(): Promise<void> {
    if (!this.channel) return;
    const ch = this.channel;

    await ch.assertExchange(RABBITMQ_EXCHANGES.DIRECT, 'direct', {
      durable: true,
    });

    await ch.assertExchange(RABBITMQ_EXCHANGES.DELAYED, 'x-delayed-message', {
      durable: true,
      arguments: { 'x-delayed-type': 'direct' },
    });

    for (const queue of Object.values(RABBITMQ_QUEUES)) {
      await ch.assertQueue(queue, { durable: true });
    }

    const directBindings: Array<[string, string]> = [
      [RABBITMQ_QUEUES.NOTIFICATION, RABBITMQ_ROUTING_KEYS.NOTIFICATION.SEND],
      [
        RABBITMQ_QUEUES.NOTIFICATION,
        RABBITMQ_ROUTING_KEYS.NOTIFICATION.SEND_TO_USER,
      ],
      [RABBITMQ_QUEUES.APPOINTMENT, RABBITMQ_ROUTING_KEYS.APPOINTMENT.CREATE],
      [
        RABBITMQ_QUEUES.APPOINTMENT,
        RABBITMQ_ROUTING_KEYS.APPOINTMENT.AUTO_CANCEL_EXPIRED,
      ],
    ];

    for (const [queue, routingKey] of directBindings) {
      await ch.bindQueue(queue, RABBITMQ_EXCHANGES.DIRECT, routingKey);
      await ch.bindQueue(queue, RABBITMQ_EXCHANGES.DELAYED, routingKey);
    }

    this.logger.log(
      `✓ Exchange declared: ${RABBITMQ_EXCHANGES.DIRECT} (direct)`,
    );
    this.logger.log(
      `✓ Exchange declared: ${RABBITMQ_EXCHANGES.DELAYED} (x-delayed-message)`,
    );
    this.logger.log(
      `✓ Queues declared & bound: ${Object.values(RABBITMQ_QUEUES).join(', ')}`,
    );
  }

  emit(routingKey: string, data: unknown): void {
    if (!this.isConnected || !this.channel) {
      this.logger.warn(
        `RabbitMQ not connected — skipping emit to [${routingKey}]`,
      );
      return;
    }

    try {
      const packet: NestJsRmqPacket = { pattern: routingKey, data };
      const content = Buffer.from(JSON.stringify(packet));
      this.channel.publish(RABBITMQ_EXCHANGES.DIRECT, routingKey, content, {
        persistent: true,
        contentType: 'application/json',
      });
      this.logger.debug(`→ emit [${routingKey}]`);
    } catch (error: any) {
      this.logger.error(
        `Error emitting to [${routingKey}]: ${(error as { message: string }).message}`,
      );
    }
  }

  async publishQueue(queue: string, data: unknown): Promise<void> {
    if (!this.isConnected || !this.channel) throw new Error('RabbitMQ is not connected');
    const content = Buffer.from(JSON.stringify(data));
    this.channel.sendToQueue(queue, content, { persistent: true, contentType: 'application/json' });
    await this.channel.waitForConfirms();
  }

  async consumeQueue(queue: string, handler: (data: unknown) => Promise<void>): Promise<void> {
    if (!this.isConnected || !this.channel) throw new Error('RabbitMQ is not connected');
    await this.channel.assertQueue(queue, { durable: true });
    await this.channel.prefetch(1);
    await this.channel.consume(queue, async (message) => {
      if (!message || !this.channel) return;
      try {
        const data: unknown = JSON.parse(message.content.toString());
        await handler(data);
        this.channel.ack(message);
      } catch (error) {
        this.logger.error(`Queue consumer failed for ${queue}`, error);
        this.channel.nack(message, false, !message.fields.redelivered);
      }
    }, { noAck: false });
  }

  async send<T = unknown>(
    routingKey: string,
    data: unknown,
    timeoutMs = DEFAULT_RPC_TIMEOUT_MS,
  ): Promise<T> {
    if (!this.isConnected || !this.channel) {
      throw new Error(
        `RabbitMQ not connected — cannot send to [${routingKey}]`,
      );
    }

    const queue = RABBITMQ_QUEUE_BY_ROUTING_KEY[routingKey];
    if (!queue) {
      throw new Error(`No queue mapped for routing key [${routingKey}]`);
    }

    const correlationId = randomUUID();
    const packet: NestJsRmqPacket = {
      pattern: routingKey,
      data,
      id: correlationId,
    };

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpc.delete(correlationId);
        reject(
          new Error(`RPC timeout for [${routingKey}] after ${timeoutMs}ms`),
        );
      }, timeoutMs);

      this.pendingRpc.set(correlationId, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });

      try {
        const content = Buffer.from(JSON.stringify(packet));
        this.channel!.sendToQueue(queue, content, {
          persistent: true,
          contentType: 'application/json',
          replyTo: REPLY_QUEUE,
          correlationId,
        });
        this.logger.debug(
          `→ send [${routingKey}] correlationId=${correlationId}`,
        );
      } catch (error: any) {
        clearTimeout(timer);
        this.pendingRpc.delete(correlationId);
        reject(
          error instanceof Error
            ? error
            : new Error('Có lỗi xảy ra', { cause: error }),
        );
      }
    });
  }

  emitWithDelay(routingKey: string, data: unknown, delayMs: number): void {
    if (!this.isConnected || !this.channel) {
      this.logger.warn(
        `RabbitMQ not connected — skipping delayed emit to [${routingKey}]`,
      );
      return;
    }

    try {
      const packet: NestJsRmqPacket = { pattern: routingKey, data };
      const content = Buffer.from(JSON.stringify(packet));
      this.channel.publish(RABBITMQ_EXCHANGES.DELAYED, routingKey, content, {
        persistent: true,
        contentType: 'application/json',
        headers: { 'x-delay': delayMs },
      });
      this.logger.debug(`→ emitWithDelay [${routingKey}] delay=${delayMs}ms`);
    } catch (error: any) {
      this.logger.error(
        `Error emitting delayed to [${routingKey}]: ${(error as { message: string }).message}`,
      );
    }
  }

  get connected(): boolean {
    return this.isConnected;
  }
}
