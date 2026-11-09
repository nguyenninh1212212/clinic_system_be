import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AccountType } from '../identity/account-type';
import { refreshCookieName } from '../utils/cookie.util';

export const RefreshToken = createParamDecorator(
  (type: AccountType, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const name = refreshCookieName(type);
    const parsed = request.cookies?.[name] as unknown;
    if (typeof parsed === 'string') return parsed;
    const value = request.headers.cookie
      ?.split(';')
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(`${name}=`))
      ?.slice(name.length + 1);
    if (!value) return undefined;
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  },
);
