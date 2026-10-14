import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const RefreshToken = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const parsedCookie = request.cookies?.refreshToken;
    if (parsedCookie) return parsedCookie;

    const cookieHeader = request.headers?.cookie;
    if (!cookieHeader) return undefined;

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
