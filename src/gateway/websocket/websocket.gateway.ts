
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Server, Socket } from 'socket.io';

import { WebSocketService } from './websocket.service';
import { JwtPayloadDto } from 'src/modules/auth/dto/jwt.dto';

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL,
    credentials: true,
    methods: ['GET', 'POST'],
  },
})
export class AppWebSocketGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly websocketService: WebSocketService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  afterInit(server: Server): void {
    this.websocketService.setServer(server);
  }

  private getToken(client: Socket): string | undefined {
    const cookieHeader = client.handshake.headers.cookie;

    const cookieToken = cookieHeader?.match(
      /(?:^|;\s*)accessToken=([^;]+)/,
    )?.[1];

    const authorization =
      client.handshake.headers.authorization;

    const token =
      client.handshake.auth?.token ||
      authorization?.split(' ')[1] ||
      (client.handshake.query?.token as string | undefined) ||
      (cookieToken
        ? decodeURIComponent(cookieToken)
        : undefined);

    return typeof token === 'string' ? token : undefined;
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.getToken(client);

      if (!token) {
        client.emit('error', {
          message: 'Authentication token is required',
        });
        client.disconnect(true);
        return;
      }

      const payload =
        this.jwtService.verify<JwtPayloadDto>(token);

      if (!payload?.id) {
        client.emit('error', {
          message: 'Invalid token format',
        });
        client.disconnect(true);
        return;
      }

      // Lưu thông tin đã xác thực để các handler khác có thể dùng.
      client.data.user = payload;

      await this.websocketService.joinUserRoom(
        client,
        String(payload.id),
      );

      const departmentCode =
        payload.department?.departmentCode;

      if (departmentCode) {
        await this.websocketService.joinDepartmentRoom(
          client,
          departmentCode,
        );
      }

      console.log(
        `WebSocket connected: ${client.id}, user: ${payload.id}`,
      );
    } catch (error) {
      console.error(
        'WebSocket authentication failed:',
        error instanceof Error ? error.message : error,
      );

      client.emit('error', {
        message: 'Invalid or expired token',
      });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    // Socket.IO tự động xóa socket khỏi tất cả room.
    console.log(`WebSocket disconnected: ${client.id}`);
  }
}
