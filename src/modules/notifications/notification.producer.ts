import { AccountType } from 'src/core/identity/account-type';
import { Injectable, Logger } from '@nestjs/common';
import { RabbitMQService } from 'src/core/rabbitmq/rabbitmq.service';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';

export interface NotificationPayload {
  departmentCode: string;
  message: string;
  type: string;
  link: string;
  title: string;
}

export interface NotificationToUserPayload {
  accountId: string;
  accountType: AccountType;
  message: string;
  type: string;
  link: string;
  title: string;
}

@Injectable()
export class NotificationProducerService {
  private readonly logger = new Logger(NotificationProducerService.name);

  constructor(private readonly rabbitMQService: RabbitMQService) {}

  sendNotification(payload: NotificationPayload): void {
    this.logger.log(
      `Gửi thông báo đến phòng ban [${payload.departmentCode}]: "${payload.title}"`,
    );
    this.rabbitMQService.emit(RABBITMQ_PATTERNS.NOTIFICATION.SEND, payload);
  }

  sendNotificationToUser(payload: NotificationToUserPayload): void {
    this.logger.log(
      `Gửi thông báo đến user [${payload.accountId}]: "${payload.title}"`,
    );
    this.rabbitMQService.emit(
      RABBITMQ_PATTERNS.NOTIFICATION.SEND_TO_USER,
      payload,
    );
  }

  /**
   * @param payload   Thông tin notification
   * @param delayMs   Thời gian delay tính bằng milliseconds
   */
  sendDelayedNotification(payload: NotificationPayload, delayMs: number): void {
    this.logger.log(
      `Gửi thông báo delay (${delayMs}ms) → phòng ban [${payload.departmentCode}]: "${payload.title}"`,
    );
    this.rabbitMQService.emitWithDelay(
      RABBITMQ_PATTERNS.NOTIFICATION.SEND,
      payload,
      delayMs,
    );
  }

  /**
   * @param payload   Thông tin notification
   * @param delayMs   Thời gian delay tính bằng milliseconds
   */
  sendDelayedNotificationToUser(
    payload: NotificationToUserPayload,
    delayMs: number,
  ): void {
    this.logger.log(
      `Gửi thông báo delay (${delayMs}ms) → user [${payload.accountId}]: "${payload.title}"`,
    );
    this.rabbitMQService.emitWithDelay(
      RABBITMQ_PATTERNS.NOTIFICATION.SEND_TO_USER,
      payload,
      delayMs,
    );
  }
}
