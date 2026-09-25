import { Injectable } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

@Injectable()
export class NotificationGatewayService {
  private server: Server;

  setServer(server: Server) {
    this.server = server;
  }

  async sendNotificationToDepartment(departmentCode: string, data: any) {
    if (this.server) {
      this.server.to(`department_${departmentCode}`).emit('notification', data);
    }
  }

  async sendNotificationToUser(userId: string, data: any) {
    if (this.server) {
      this.server.to(`user_${userId}`).emit('notification', data);
    }
  }

  async sendNotificationToAll(data: any) {
    if (this.server) {
      this.server.emit('notification', data);
    }
  }

  async sendToRoom(room: string, event: string, data: unknown) {
    if (this.server) {
      this.server.to(room).emit(event, data);
    }
  }

  async joinDepartmentRoom(client: Socket, departmentCode: string) {
    await client.join(`department_${departmentCode}`);
  }

  async joinUserRoom(client: Socket, userId: string) {
    await client.join(`user_${userId}`);
  }
  async leaveDepartmentRoom(client: Socket, departmentCode: string) {
    await client.leave(`department_${departmentCode}`);
  }
  async leaveUserRoom(client: Socket, userId: string) {
    await client.leave(`user_${userId}`);
  }
}
