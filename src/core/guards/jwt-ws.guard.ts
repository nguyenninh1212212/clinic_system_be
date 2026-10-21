import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { AccountType } from '../identity/account-type';
import { SessionService } from '../identity/session.service';

@Injectable()
export class JwtWsGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient<Socket>();
    const header = client.handshake.headers.authorization;
    const token: unknown =
      client.handshake.auth?.token ??
      (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (typeof token !== 'string' || !token)
      throw new WsException('Missing access token');
    try {
      client.data.user = await this.sessions.authenticate(token, [
        AccountType.STAFF,
        AccountType.PATIENT,
      ]);
      return true;
    } catch {
      throw new WsException('Invalid or expired access session');
    }
  }
}
