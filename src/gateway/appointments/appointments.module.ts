
import { Module } from '@nestjs/common';

import { WebSocketModule } from '../websocket/websocket.module';
import { AppointmentsService } from './appointments.service';

@Module({
  imports: [
    WebSocketModule,
  ],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
