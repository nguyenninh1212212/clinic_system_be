import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { SessionService } from 'src/core/identity/session.service';
import { AccountType } from 'src/core/identity/account-type';
import { WebSocketService } from './websocket.service';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || process.env.FRONTEND_URL,
    credentials: true,
    methods: ['GET', 'POST'],
  },
})
export class AppWebSocketGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;
  constructor(
    private readonly sockets: WebSocketService,
    private readonly sessions: SessionService,
  ) {}
  afterInit(server: Server) {
    this.sockets.setServer(server);
  }
  async handleConnection(client: Socket) {
    try {
      const token: unknown =
        client.handshake.auth?.token ||
        client.handshake.headers.authorization?.replace(/^Bearer /, '');
      if (typeof token !== 'string') throw new Error('Missing access token');
      const actor = await this.sessions.authenticate(token, [
        AccountType.STAFF,
        AccountType.PATIENT,
      ]);
      Object.assign(client.data, {
        accountType: actor.accountType,
        accountId: actor.id,
        accessToken: token,
      });
      await this.sockets.joinAccountRoom(client, actor.accountType, actor.id);
      if (actor.accountType === AccountType.STAFF) {
        await client.join('accounts:STAFF');
        if (actor.department?.departmentCode)
          await this.sockets.joinDepartmentRoom(
            client,
            actor.department.departmentCode,
          );
      }
    } catch {
      client.emit('error', {
        message: 'Invalid, revoked or expired access token',
      });
      client.disconnect(true);
    }
  }
  handleDisconnect(_client: Socket) {}
}
