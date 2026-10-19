jest.mock('../users/users.service', () => ({ UsersService: jest.fn() }));
jest.mock('src/core/cache/redis-cache.service', () => ({ RedisService: jest.fn() }));
jest.mock('src/core/logger/logger.service', () => ({ LoggerService: jest.fn() }));
jest.mock('./social-auth.service', () => ({ SocialAuthService: jest.fn() }));

import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('Password login identifiers', () => {
  const user = { id: 'user-1', email: 'user@example.com', phone: '0901234567', password: 'hash', isActive: true };
  let service: AuthService;
  let users: any;
  let redis: any;

  beforeEach(() => {
    users = { findByEmail: jest.fn().mockResolvedValue(user), findByPhone: jest.fn().mockResolvedValue(user) };
    redis = { get: jest.fn().mockResolvedValue(null), getTTL: jest.fn().mockResolvedValue(60), set: jest.fn() };
    const logger = { log: jest.fn(), logAuthError: jest.fn() };
    service = new AuthService(users, {} as any, redis, logger as any, {} as any);
    jest.spyOn(service as any, 'comparePasswords').mockResolvedValue(true);
    jest.spyOn(service as any, 'issueUserSession').mockResolvedValue({ accessToken: 'token' });
  });

  it.each(['user@example.com', '0901234567'])('logs in using %s', async (identifier) => {
    await expect(service.login(identifier, 'password', {} as any)).resolves.toEqual({ accessToken: 'token' });
    expect(identifier.includes('@') ? users.findByEmail : users.findByPhone).toHaveBeenCalledWith(identifier);
    expect(redis.get).toHaveBeenCalledWith(`lock_account:${user.email}`);
  });

  it('enforces an existing email account lock when using a phone number', async () => {
    redis.get.mockResolvedValue('true');
    await expect(service.login(user.phone, 'password', {} as any)).rejects.toBeInstanceOf(ForbiddenException);
    expect((service as any).issueUserSession).not.toHaveBeenCalled();
  });

  it('counts incorrect phone login passwords against the same email account', async () => {
    jest.spyOn(service as any, 'comparePasswords').mockResolvedValue(false);
    await expect(service.login(user.phone, 'wrong', { ipAddress: '127.0.0.1' } as any)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(redis.set).toHaveBeenCalledWith(`failed_login_attempts:${user.email}`, expect.any(String), expect.any(Number));
    expect((service as any).issueUserSession).not.toHaveBeenCalled();
  });

  it('rejects inactive accounts using phone login', async () => {
    users.findByPhone.mockResolvedValue({ ...user, isActive: false });
    await expect(service.login(user.phone, 'password', {} as any)).rejects.toBeInstanceOf(ForbiddenException);
    expect((service as any).issueUserSession).not.toHaveBeenCalled();
  });
});
