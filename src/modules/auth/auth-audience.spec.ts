import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { UserRole } from 'src/core/enums/commom.enum';
import { LoggerService } from 'src/core/logger/logger.service';
import { UsersService } from '../users/users.service';
import { AuthService, AuthAudience } from './auth.service';
import { SocialAuthService } from './social-auth.service';

jest.mock('bcrypt', () => ({ compare: jest.fn() }));
jest.mock('node:crypto', () => ({ randomUUID: () => 'new-session' }));
jest.mock('../users/users.service', () => ({ UsersService: class {} }));
jest.mock('./social-auth.service', () => ({ SocialAuthService: class {} }));

const compare = bcrypt.compare as jest.MockedFunction<
  (password: string, hash: string) => Promise<boolean>
>;

describe('Auth account audiences', () => {
  let service: AuthService;
  let users: {
    findByEmail: jest.Mock;
    findByPhone: jest.Mock;
    register: jest.Mock;
    registerMedical: jest.Mock;
  };
  let redis: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let jwt: { sign: jest.Mock };
  let social: { verifyGoogleToken: jest.Mock };
  const user = {
    id: 'user-1',
    email: 'user@example.com',
    fullName: 'User',
    role: UserRole.USER,
    password: 'hashed',
    isActive: true,
  };

  beforeEach(() => {
    users = {
      findByEmail: jest.fn().mockResolvedValue({ ...user }),
      findByPhone: jest.fn().mockResolvedValue({ ...user }),
      register: jest.fn().mockResolvedValue({ ...user }),
      registerMedical: jest
        .fn()
        .mockResolvedValue({ ...user, role: UserRole.STAFF }),
    };
    redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    jwt = { sign: jest.fn().mockReturnValue('signed-token') };
    social = { verifyGoogleToken: jest.fn() };
    service = new AuthService(
      users as unknown as UsersService,
      jwt as unknown as JwtService,
      redis as unknown as RedisService,
      { log: jest.fn(), logAuthError: jest.fn() } as unknown as LoggerService,
      social as unknown as SocialAuthService,
    );
    compare.mockResolvedValue(true);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each(
    Object.values(UserRole).flatMap((role) =>
      (['PATIENT', 'MEDICAL'] as AuthAudience[]).map((audience) => ({
        role,
        audience,
      })),
    ),
  )(
    'checks $role logging into $audience before issuing tokens',
    async ({ role, audience }) => {
      users.findByEmail.mockResolvedValue({ ...user, role });
      const allowed =
        audience === 'PATIENT'
          ? role === UserRole.USER
          : [
              UserRole.ADMIN,
              UserRole.SUPER_ADMIN,
              UserRole.STAFF,
              UserRole.MANAGER,
            ].includes(role);
      const login = service.login(user.email, 'password', {}, audience);
      if (allowed) {
        await expect(login).resolves.toMatchObject({
          accessToken: 'signed-token',
          user: { role },
        });
        expect(redis.set).toHaveBeenCalledWith(
          'user_session:user-1',
          'new-session',
          expect.any(Number),
        );
      } else {
        await expect(login).rejects.toBeInstanceOf(ForbiddenException);
        expect(jwt.sign).not.toHaveBeenCalled();
        expect(redis.set).not.toHaveBeenCalled();
      }
    },
  );

  it('supports phone login for medical staff', async () => {
    users.findByPhone.mockResolvedValue({ ...user, role: UserRole.STAFF });
    await expect(
      service.login('0901234567', 'password', {}, 'MEDICAL'),
    ).resolves.toMatchObject({ user: { role: UserRole.STAFF } });
    expect(users.findByPhone).toHaveBeenCalledWith('0901234567');
  });

  it('does not issue tokens for inactive medical accounts', async () => {
    users.findByEmail.mockResolvedValue({
      ...user,
      role: UserRole.STAFF,
      isActive: false,
    });
    await expect(
      service.login(user.email, 'password', {}, 'MEDICAL'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  it('rejects an incorrect password before checking the audience', async () => {
    compare.mockResolvedValue(false);
    await expect(
      service.login(user.email, 'wrong', {}, 'MEDICAL'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  it('keeps legacy login restricted to patients', async () => {
    users.findByEmail.mockResolvedValue({ ...user, role: UserRole.STAFF });
    await expect(
      service.login(user.email, 'password', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('keeps social sign-in restricted to patients', async () => {
    social.verifyGoogleToken.mockResolvedValue({});
    Object.assign(users, {
      findOrCreateSocialUser: jest
        .fn()
        .mockResolvedValue({ ...user, role: UserRole.STAFF }),
    });
    await expect(
      service.loginWithGoogle('google-token', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('creates medical accounts without replacing the administrator session or returning passwords', async () => {
    const dto = {
      email: user.email,
      password: 'Password123',
      fullName: user.fullName,
    };
    await expect(service.registerMedical(dto)).resolves.toEqual({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: UserRole.STAFF,
    });
    expect(users.registerMedical).toHaveBeenCalledWith(dto);
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });
});
