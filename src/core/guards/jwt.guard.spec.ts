import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AccountType } from '../identity/account-type';
import { SessionService } from '../identity/session.service';
import { AnyAccountJwtGuard, JwtGuard, PatientJwtGuard } from './jwt.guard';

describe('Account-specific JWT guards', () => {
  const authenticate = jest.fn();
  const service = { authenticate } as unknown as SessionService;
  const context = (authorization?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { authorization } }),
      }),
    }) as unknown as ExecutionContext;
  beforeEach(() =>
    authenticate.mockReset().mockResolvedValue({ id: 'account' }),
  );
  it.each([undefined, '', 'Basic token', 'Bearer', 'Bearer token extra'])(
    'rejects malformed authorization %s',
    async (header) => {
      await expect(
        new JwtGuard(service).canActivate(context(header)),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(authenticate).not.toHaveBeenCalled();
    },
  );
  it.each([
    [JwtGuard, [AccountType.STAFF]],
    [PatientJwtGuard, [AccountType.PATIENT]],
    [AnyAccountJwtGuard, [AccountType.STAFF, AccountType.PATIENT]],
  ] as const)(
    'passes its explicit account types to the verified session service',
    async (Guard, types) => {
      await expect(
        new Guard(service).canActivate(context('Bearer access-token')),
      ).resolves.toBe(true);
      expect(authenticate).toHaveBeenCalledWith('access-token', types);
    },
  );
  it('propagates revoked/wrong-type session failures', async () => {
    authenticate.mockRejectedValue(new UnauthorizedException());
    await expect(
      new PatientJwtGuard(service).canActivate(context('Bearer refresh-token')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
