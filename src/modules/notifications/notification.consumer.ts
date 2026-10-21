import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { NotificationGatewayService } from 'src/gateway/notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { NotificationsService } from './notifications.service';
import * as notificationProducer from './notification.producer';
import { Channel, ConsumeMessage } from 'amqplib';

@Controller()
export class NotificationListenerController {
  private readonly logger = new Logger('NotificationListener');

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly notificationGatewayService: NotificationGatewayService,
    private readonly usersService: UsersService,
  ) {}

  // @EventPattern(RABBITMQ_PATTERNS.NOTIFICATION.SEND)
  // async handleNotification(@Payload() payload: notificationProducer.NotificationPayload, @Ctx() context: RmqContext) {
  //   const channel = context.getChannelRef();
  //   const message = context.getMessage();
  //   try {
  //     this.logger.log(`Đã nhận thông báo: ${payload.title}`);
  //     this.logger.log(`Xử lý thông báo cho phòng ban: ${payload.departmentCode}`);

  //     if (users.length === 0) {
  //       this.logger.warn(`Không tìm thấy người dùng nào cho phòng ban: ${payload.departmentCode}`);
  //       return {
  //         success: true,
  //         processedUsers: 0,
  //         createdNotifications: 0,
  //       };
  //     }

  //     const notificationPromises = users.map((user) =>
  //       this.notificationsService.createNotification({
  //         title: payload.title,
  //         message: payload.message,
  //         type: payload.type,
  //         link: payload.link,
  //         userId: user.id,
  //       }),
  //     );

  //     const notifications = await Promise.all(notificationPromises);

  //     await this.notificationGatewayService.sendNotificationToDepartment(payload.departmentCode, {
  //       message: payload.message,
  //       type: payload.type,
  //       title: payload.title,
  //     });

  //     this.logger.log(
  //       `✓ Thông báo đã được xử lý: ${notifications.length} thông báo đã được tạo cho ${users.length} người dùng`,
  //     );

  //     channel.ack(message);
  //     return {
  //       success: true,
  //       processedUsers: users.length,
  //       createdNotifications: notifications.length,
  //     };
  //   } catch (error) {
  //     this.logger.error(`✗ Error processing notification: ${error.message}`);
  //     channel.nack(message, false, true);
  //   }
  // }
  @EventPattern(RABBITMQ_PATTERNS.NOTIFICATION.SEND_TO_USER)
  async sendNotificationToUser(
    @Payload() payload: notificationProducer.NotificationToUserPayload,
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef() as Channel;
    const message = context.getMessage() as ConsumeMessage;
    try {
      this.logger.log(
        `Đã gửi thông báo tới người dùng ID: ${payload.userId}, Tiêu đề: ${payload.title}`,
      );
      await this.notificationsService.createNotification({
        title: payload.title,
        message: payload.message,
        type: payload.type,
        link: payload.link,
        userId: payload.userId,
      });

      this.notificationGatewayService.sendNotificationToUser(payload.userId, {
        message: payload.message,
        type: payload.type,
        title: payload.title,
      });
      this.logger.log(`Đã gửi thông báo tới người dùng ID: ${payload.userId}`);
      channel.ack(message);
    } catch (error: any) {
      this.logger.error(
        `Lỗi gửi thông báo tới người dùng ID: ${payload.userId}, Lỗi: ${(error as { message: string }).message}`,
      );
      channel.nack(message, false, true);
    }
  }
}
