import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { RedisService } from '../cache/redis-cache.service';
import { JwtPayloadDto } from 'src/modules/auth/dto/jwt.dto';
import type { Request as ExpressRequest } from 'express';

type AuthenticatedRequest = Omit<ExpressRequest, 'user'> & {
  user: JwtPayloadDto;
};

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private readonly redisService: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException('Token không hợp lệ');
    }
    try {
      const payload: JwtPayloadDto = await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_SECRET,
      });
      const storedSessionId = await this.redisService.get(
        `user_session:${payload.id}`,
      );
      if (storedSessionId !== payload.sessionId) {
        throw new UnauthorizedException('Phiên đăng nhập không hợp lệ');
      }
      const isActive = await this.redisService.get(`user_active:${payload.id}`);
      if (isActive === 'false') {
        throw new UnauthorizedException('Tài khoản không hoạt động');
      }
      request.user = payload;
    } catch {
      throw new UnauthorizedException('Token không hợp lệ');
    }
    return true;
  }

  private extractTokenFromHeader(
    request: AuthenticatedRequest,
  ): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
