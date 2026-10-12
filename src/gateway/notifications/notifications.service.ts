
import { Injectable } from '@nestjs/common';
import { Socket } from 'socket.io';

import { WebSocketService } from '../websocket/websocket.service';

@Injectable()
export class NotificationGatewayService {
  constructor(
    private readonly websocketService: WebSocketService,
  ) {}

  async sendNotificationToDepartment(
    departmentCode: string,
    data: unknown,
  ): Promise<void> {
    this.websocketService.emitToDepartment(
      departmentCode,
      'notification',
      data,
    );
  }

  async sendNotificationToUser(
    userId: string,
    data: unknown,
  ): Promise<void> {
    this.websocketService.emitToUser(
      userId,
      'notification',
      data,
    );
  }

  async sendNotificationToAll(
    data: unknown,
  ): Promise<void> {
    this.websocketService.emitToAll(
      'notification',
      data,
    );
  }

  async sendToRoom(
    room: string,
    event: string,
    data: unknown,
  ): Promise<void> {
    this.websocketService.sendToRoom(room, event, data);
  }

  async joinDepartmentRoom(
    client: Socket,
    departmentCode: string,
  ): Promise<void> {
    await this.websocketService.joinDepartmentRoom(
      client,
      departmentCode,
    );
  }

  async joinUserRoom(
    client: Socket,
    userId: string,
  ): Promise<void> {
    await this.websocketService.joinUserRoom(
      client,
      userId,
    );
  }

  async leaveDepartmentRoom(
    client: Socket,
    departmentCode: string,
  ): Promise<void> {
    await this.websocketService.leaveDepartmentRoom(
      client,
      departmentCode,
    );
  }

  async leaveUserRoom(
    client: Socket,
    userId: string,
  ): Promise<void> {
    await this.websocketService.leaveUserRoom(
      client,
      userId,
    );
  }
}
