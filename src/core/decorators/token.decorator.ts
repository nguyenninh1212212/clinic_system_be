import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export const RefreshToken = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();

    const cookieHeader = request.headers?.cookie;
    if (!cookieHeader) return undefined;
    const parsedCookie = request.cookies?.refreshToken as string;
    if (parsedCookie) return parsedCookie;
    const refreshTokenCookie = cookieHeader
      .split(';')
      .map((cookie: string) => cookie.trim())
      .find((cookie: string) => cookie.startsWith('refreshToken='));

    if (!refreshTokenCookie) return undefined;

    const value = refreshTokenCookie.slice('refreshToken='.length);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  },
);
