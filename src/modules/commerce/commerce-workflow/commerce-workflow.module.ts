import { WorkflowNotificationsService } from './workflow-notifications.service';
import { ConsumedEvent } from './entities/consumed-event.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WebSocketModule } from '../../../gateway/websocket/websocket.module';
import { InventoryModule } from '../../inventory/inventory.module';
import { PaymentsModule } from '../../payments/payments.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CommerceWorkflowService } from './commerce-workflow.service';
import { OutboxEvent } from './entities/outbox-event.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([OutboxEvent, ConsumedEvent]),
    PaymentsModule,
    NotificationsModule,
    InventoryModule,
    WebSocketModule,
  ],
  providers: [CommerceWorkflowService, WorkflowNotificationsService],
})
export class CommerceWorkflowModule {}
