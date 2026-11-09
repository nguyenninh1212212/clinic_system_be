import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { NotificationGatewayService } from 'src/gateway/notifications/notifications.service';
import { NotificationsService } from './notifications.service';
import * as notificationProducer from './notification.producer';
import { Channel, ConsumeMessage } from 'amqplib';

@Controller()
export class NotificationListenerController {
  private readonly logger = new Logger('NotificationListener');

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly notificationGatewayService: NotificationGatewayService,
  ) {}

  @EventPattern(RABBITMQ_PATTERNS.NOTIFICATION.SEND_TO_USER)
  async sendNotificationToUser(
    @Payload() payload: notificationProducer.NotificationToUserPayload,
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef() as Channel;
    const message = context.getMessage() as ConsumeMessage;
    try {
      this.logger.log(
        `Đã gửi thông báo tới người dùng ID: ${payload.accountId}, Tiêu đề: ${payload.title}`,
      );
      await this.notificationsService.createNotification({
        title: payload.title,
        message: payload.message,
        type: payload.type,
        link: payload.link,
        recipientId: payload.accountId,
        recipientType: payload.accountType,
      });

      this.notificationGatewayService.sendNotificationToAccount(
        payload.accountType,
        payload.accountId,
        {
          message: payload.message,
          type: payload.type,
          title: payload.title,
        },
      );
      this.logger.log(
        `Đã gửi thông báo tới người dùng ID: ${payload.accountId}`,
      );
      channel.ack(message);
    } catch (error: any) {
      this.logger.error(
        `Lỗi gửi thông báo tới người dùng ID: ${payload.accountId}, Lỗi: ${(error as { message: string }).message}`,
      );
      channel.nack(message, false, true);
    }
  }
}
