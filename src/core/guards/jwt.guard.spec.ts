import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { RedisService } from '../cache/redis-cache.service';
import { JwtGuard } from './jwt.guard';

describe('JwtGuard', () => {
  const payload = { id: 'user-1', sessionId: 'session-1', role: 'STAFF' };
  let guard: JwtGuard;
  let verifyAsync: jest.Mock;
  let get: jest.Mock;

  beforeEach(() => {
    verifyAsync = jest.fn().mockResolvedValue(payload);
    get = jest
      .fn()
      .mockImplementation((key: string) =>
        Promise.resolve(
          key.startsWith('user_session:') ? payload.sessionId : 'true',
        ),
      );
    guard = new JwtGuard(
      { verifyAsync } as unknown as JwtService,
      { get } as unknown as RedisService,
    );
  });

  function requestContext(authorization?: string) {
    const request = { headers: { authorization }, user: undefined };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { request, context };
  }

  it.each([undefined, '', 'Basic token', 'Bearer'])(
    'rejects invalid authorization %s',
    async (header) => {
      const { context } = requestContext(header);
      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(verifyAsync).not.toHaveBeenCalled();
    },
  );

  it('sets the verified user for subsequent authorization guards', async () => {
    const { request, context } = requestContext('Bearer valid-token');
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual(payload);
    expect(verifyAsync).toHaveBeenCalledWith('valid-token', {
      secret: process.env.JWT_SECRET,
    });
  });

  it('rejects expired or invalid tokens', async () => {
    verifyAsync.mockRejectedValue(new Error('expired'));
    await expect(
      guard.canActivate(requestContext('Bearer token').context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects revoked sessions', async () => {
    get.mockResolvedValue('different-session');
    await expect(
      guard.canActivate(requestContext('Bearer token').context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects inactive accounts', async () => {
    get.mockImplementation((key: string) =>
      Promise.resolve(
        key.startsWith('user_session:') ? payload.sessionId : 'false',
      ),
    );
    await expect(
      guard.canActivate(requestContext('Bearer token').context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
