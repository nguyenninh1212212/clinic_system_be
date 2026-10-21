import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NotificationListenerController } from './notification.consumer';
import { NotificationProducerService } from './notification.producer';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notification } from './entities/notification.entity';
import { JwtService } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { RabbitMQModule } from 'src/core/rabbitmq/rabbitmq.module';
import { NotificationsModule as GatewayNotificationsModule } from 'src/gateway/notifications/notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Notification]),
    UsersModule,
    RabbitMQModule,
    GatewayNotificationsModule,
  ],
  controllers: [NotificationsController, NotificationListenerController],
  providers: [NotificationsService, NotificationProducerService, JwtService],
  exports: [NotificationsService, NotificationProducerService],
})
export class NotificationsModule {}
