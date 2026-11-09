import type { CookieOptions, Response } from 'express';
import { AccountType } from '../identity/account-type';

export const refreshCookieName = (type: AccountType) =>
  type === AccountType.STAFF ? 'staffRefreshToken' : 'patientRefreshToken';
const options = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  path: '/api/v1/auth',
});
export const clearRefreshTokenCookie = (res: Response, type: AccountType) =>
  res.clearCookie(refreshCookieName(type), options());
export const setRefreshTokenCookie = (
  res: Response,
  token: string,
  type: AccountType,
) =>
  res.cookie(refreshCookieName(type), token, {
    ...options(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
