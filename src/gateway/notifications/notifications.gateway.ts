import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { NotificationGatewayService } from './notifications.service';
import { JwtWsGuard } from 'src/core/guards/jwt-ws.guard';
import { JwtPayloadDto } from 'src/modules/auth/dto/jwt.dto';

@WebSocketGateway({
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
    credentials: true,
  },
  namespace: 'notifications',
})
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

  constructor(
    private readonly notificationsService: NotificationGatewayService,
    private readonly jwtService: JwtService,
  ) { }

  afterInit(server: Server) {
    this.notificationsService.setServer(server);
  }

  async handleConnection(client: Socket) {
    try {
      const cookieHeader = client.handshake.headers?.cookie;
      const cookieToken = cookieHeader?.match(/(?:^|;\s*)accessToken=([^;]+)/)?.[1];
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers.authorization?.split(' ')[1] ||
        (client.handshake.query?.token as string) ||
        (cookieToken ? decodeURIComponent(cookieToken) : undefined);

      console.log('WebSocket connection attempt with token:', token ? 'provided' : 'missing');

      if (!token) {
        console.error('No token provided');
        client.emit('error', { message: 'Authentication token is required' });
        return client.disconnect(true);
      }
      let payload: JwtPayloadDto;
      try {
        payload = this.jwtService.verify(token);
      } catch (error) {
        console.error('Token verification failed:', error.message);
        client.emit('error', {
          message: 'Invalid or expired token',
          error: error.message,
        });
        return client.disconnect(true);
      }

      if (!payload) {
        console.error('Token missing sub claim');
        client.emit('error', { message: 'Invalid token format' });
        return client.disconnect(true);
      }
      await this.notificationsService.joinDepartmentRoom(client, payload.department?.departmentCode || '');
      await this.notificationsService.joinUserRoom(client, payload.id);

      console.log(`Client connected: ${client.id}, User ID: ${payload.id}`);
    } catch (error) {
      console.error('WebSocket connection error:', error.message);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket) {
    try {
      const cookieHeader = client.handshake.headers?.cookie;
      const cookieToken = cookieHeader?.match(/(?:^|;\s*)accessToken=([^;]+)/)?.[1];
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers['authorization']?.split(' ')[1] ||
        (cookieToken ? decodeURIComponent(cookieToken) : undefined);
      if (token) {
        const payload = this.jwtService.verify(token);
        if (payload?.id) {
          await this.notificationsService.leaveDepartmentRoom(client, payload.department.departmentCode);
          await this.notificationsService.leaveUserRoom(client, payload.id);
          console.log(`Client disconnected: ${client.id}, User ID: ${payload.id}`);
        }
      }
    } catch (error) {
      console.error('WebSocket disconnect error:', error.message);
    }
  }

  @UseGuards(JwtWsGuard)
  @SubscribeMessage('subscribe')
  async handleSubscribe(@ConnectedSocket() client: Socket, @MessageBody() data: { event: string }) {
    if (data?.event) {
      await client.join(data.event);
      return { event: 'subscribed', success: true, room: data.event };
    }
    return { event: 'subscribed', success: false };
  }

  @UseGuards(JwtWsGuard)
  @SubscribeMessage('unsubscribe')
  async handleUnsubscribe(@ConnectedSocket() client: Socket, @MessageBody() data: { event: string }) {
    if (data?.event) {
      await client.leave(data.event);
      return { event: 'unsubscribed', success: true, room: data.event };
    }
    return { event: 'unsubscribed', success: false };
  }
}
