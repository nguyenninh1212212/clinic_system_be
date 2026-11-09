import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from '../decorators/roles.decorator';
import { UserRole } from '../enums/commom.enum';
import { RolesGuard } from './roles.guard';

@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER, UserRole.STAFF)
class ProtectedController {
  read() {}

  @Roles(UserRole.SUPER_ADMIN)
  remove() {}

  @Roles(UserRole.USER)
  ownRecords() {}
}

class AuthenticatedController {
  read() {}
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  function context(
    controller: typeof ProtectedController | typeof AuthenticatedController,
    method: string,
    role?: string,
  ): ExecutionContext {
    return {
      getHandler: () =>
        (controller.prototype as unknown as Record<string, () => void>)[method],
      getClass: () => controller,
      switchToHttp: () => ({
        getRequest: () => ({
          user: role ? { role, accountType: 'STAFF' } : undefined,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it.each([
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.MANAGER,
    UserRole.STAFF,
  ])('allows %s for internal operations', (role) => {
    expect(guard.canActivate(context(ProtectedController, 'read', role))).toBe(
      true,
    );
  });

  it.each([UserRole.USER, UserRole.GUEST, 'UNKNOWN'])(
    'denies %s for internal operations',
    (role) => {
      expect(
        guard.canActivate(context(ProtectedController, 'read', role)),
      ).toBe(false);
    },
  );

  it('denies missing authentication without throwing a TypeError', () => {
    expect(guard.canActivate(context(ProtectedController, 'read'))).toBe(false);
  });

  it.each(Object.values(UserRole))(
    'restricts deletion for %s using method metadata',
    (role) => {
      expect(
        guard.canActivate(context(ProtectedController, 'remove', role)),
      ).toBe(role === UserRole.SUPER_ADMIN);
    },
  );

  it('allows a self-service override on an internal controller', () => {
    expect(
      guard.canActivate(
        context(ProtectedController, 'ownRecords', UserRole.USER),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        context(ProtectedController, 'ownRecords', UserRole.STAFF),
      ),
    ).toBe(false);
  });

  it('leaves authentication-only routes to JwtGuard', () => {
    expect(
      guard.canActivate(
        context(AuthenticatedController, 'read', UserRole.USER),
      ),
    ).toBe(true);
  });
});
