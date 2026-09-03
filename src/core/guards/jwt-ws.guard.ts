import { ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';

@Injectable()
export class JwtWsGuard {
  getRequest(context: ExecutionContext) {
    const client = context.switchToWs().getClient();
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
    return user;
  }
}
