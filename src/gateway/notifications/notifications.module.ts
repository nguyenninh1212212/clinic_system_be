
import { Module } from '@nestjs/common';

import { WebSocketModule } from '../websocket/websocket.module';
import { NotificationGatewayService } from './notifications.service';

@Module({
  imports: [WebSocketModule],
  providers: [NotificationGatewayService],
  exports: [NotificationGatewayService],
})
export class NotificationsModule {}
