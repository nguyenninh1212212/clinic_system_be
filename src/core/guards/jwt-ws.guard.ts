import { ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';
@Injectable()
export class JwtWsGuard {
  getRequest(context: ExecutionContext) {
    const client = context.switchToWs().getClient<Socket>();
    const authHeader = client.handshake?.headers?.authorization;

    if (!authHeader) {
      throw new WsException('Missing authorization header');
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      throw new WsException('Invalid token');
    }

    return {
      headers: {
        authorization: `Bearer ${token}`,
      },
    };
  }

  handleRequest(err: any, user: any) {
    if (err || !user) {
      throw new WsException('Invalid credentials');
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return user;
  }
}
