import { Injectable, Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { AccountType } from 'src/core/identity/account-type';
import { SessionService } from 'src/core/identity/session.service';

export const accountRoom = (type: AccountType, id: string | number) =>
  `account:${type}:${id}`;

interface socketDataType {
  accessToken: string;
  accountType: AccountType;
  accountId: string;
}
@Injectable()
export class WebSocketService {
  private server: Server | null = null;
  private readonly logger = new Logger(WebSocketService.name);
  constructor(private readonly sessions: SessionService) {}
  setServer(server: Server) {
    this.server = server;
  }
  private async deliver(room: string, event: string, data: unknown) {
    try {
      const sockets = (await this.server?.in(room).fetchSockets()) ?? [];
      for (const socket of sockets) {
        const sd: socketDataType = socket.data;
        try {
          const actor = await this.sessions.authenticate(sd.accessToken);
          if (sd.accountType !== actor.accountType || sd.accountId !== actor.id)
            throw new Error('Identity changed');
          socket.emit(event, data);
        } catch {
          socket.disconnect(true);
        }
      }
    } catch {
      this.logger.warn(
        'Realtime delivery unavailable; persisted records are retained',
      );
    }
  }
  emitToAccount(
    type: AccountType,
    id: string | number,
    event: string,
    data: unknown,
  ) {
    return this.deliver(accountRoom(type, id), event, data);
  }
  emitToUser(id: string | number, event: string, data: unknown) {
    return this.emitToAccount(AccountType.STAFF, id, event, data);
  }
  emitToDepartment(code: string, event: string, data: unknown) {
    return this.deliver(`department_${code}`, event, data);
  }
  emitToAll(event: string, data: unknown) {
    return this.deliver('accounts:STAFF', event, data);
  }
  sendToRoom(room: string, event: string, data: unknown) {
    return this.deliver(room, event, data);
  }
  async joinAccountRoom(client: Socket, type: AccountType, id: string) {
    await client.join(accountRoom(type, id));
  }
  async joinUserRoom(client: Socket, id: string) {
    await this.joinAccountRoom(client, AccountType.STAFF, id);
  }
  async leaveUserRoom(client: Socket, id: string) {
    await client.leave(accountRoom(AccountType.STAFF, id));
  }
  async joinDepartmentRoom(client: Socket, code: string) {
    if (
      (client.data as socketDataType).accountType === AccountType.STAFF &&
      code
    )
      await client.join(`department_${code}`);
  }
  async leaveDepartmentRoom(client: Socket, code: string) {
    await client.leave(`department_${code}`);
  }
}
