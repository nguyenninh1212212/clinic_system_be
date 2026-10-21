import { AccountType } from 'src/core/identity/account-type';
import { Injectable } from '@nestjs/common';
import { Socket } from 'socket.io';

import { WebSocketService } from '../websocket/websocket.service';

@Injectable()
export class NotificationGatewayService {
  constructor(private readonly websocketService: WebSocketService) {}

  sendNotificationToDepartment(departmentCode: string, data: unknown) {
    this.websocketService.emitToDepartment(
      departmentCode,
      'notification',
      data,
    );
  }

  sendNotificationToAccount(type: AccountType, id: string, data: unknown) {
    return this.websocketService.emitToAccount(type, id, 'notification', data);
  }

  sendNotificationToUser(userId: string, data: unknown) {
    this.websocketService.emitToUser(userId, 'notification', data);
  }

  sendNotificationToAll(data: unknown) {
    this.websocketService.emitToAll('notification', data);
  }

  sendToRoom(room: string, event: string, data: unknown) {
    this.websocketService.sendToRoom(room, event, data);
  }

  async joinDepartmentRoom(
    client: Socket,
    departmentCode: string,
  ): Promise<void> {
    await this.websocketService.joinDepartmentRoom(client, departmentCode);
  }

  async joinUserRoom(client: Socket, userId: string): Promise<void> {
    await this.websocketService.joinUserRoom(client, userId);
  }

  async leaveDepartmentRoom(
    client: Socket,
    departmentCode: string,
  ): Promise<void> {
    await this.websocketService.leaveDepartmentRoom(client, departmentCode);
  }

  async leaveUserRoom(client: Socket, userId: string): Promise<void> {
    await this.websocketService.leaveUserRoom(client, userId);
  }
}
