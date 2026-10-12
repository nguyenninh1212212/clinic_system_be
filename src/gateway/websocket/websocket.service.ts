
import { Injectable } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

@Injectable()
export class WebSocketService {
  private server: Server | null = null;

  setServer(server: Server): void {
    this.server = server;
  }

  private getServer(): Server {
    if (!this.server) {
      throw new Error('WebSocket server has not been initialized');
    }

    return this.server;
  }

  // Emit tới một user
  emitToUser(
    userId: string | number,
    event: string,
    data: unknown,
  ): void {
    this.server
      ?.to(`user_${userId}`)
      .emit(event, data);
  }

  // Emit tới một department
  emitToDepartment(
    departmentCode: string,
    event: string,
    data: unknown,
  ): void {
    this.server
      ?.to(`department_${departmentCode}`)
      .emit(event, data);
  }

  // Emit tới toàn bộ client đang kết nối
  emitToAll(event: string, data: unknown): void {
    this.server?.emit(event, data);
  }

  // Emit tới room cụ thể
  sendToRoom(
    room: string,
    event: string,
    data: unknown,
  ): void {
    this.server?.to(room).emit(event, data);
  }

  async joinUserRoom(
    client: Socket,
    userId: string | number,
  ): Promise<void> {
    await client.join(`user_${userId}`);
  }

  async joinDepartmentRoom(
    client: Socket,
    departmentCode: string,
  ): Promise<void> {
    if (!departmentCode) return;

    await client.join(`department_${departmentCode}`);
  }

  async leaveUserRoom(
    client: Socket,
    userId: string | number,
  ): Promise<void> {
    await client.leave(`user_${userId}`);
  }

  async leaveDepartmentRoom(
    client: Socket,
    departmentCode: string,
  ): Promise<void> {
    if (!departmentCode) return;

    await client.leave(`department_${departmentCode}`);
  }
}
