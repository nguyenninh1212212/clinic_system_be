import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { UserRole } from 'src/core/enums/commom.enum';
import { AccountType } from 'src/core/identity/account-type';
import { PasswordService } from 'src/core/identity/password.service';
import { SessionService } from 'src/core/identity/session.service';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

jest.mock('../users/users.service', () => ({ UsersService: class {} }));
describe('Staff password authentication', () => {
  const user = {
    id: 'staff-id',
    email: 'staff@test.local',
    role: UserRole.STAFF,
    password: 'hash',
    isActive: true,
    authVersion: 0,
  };
  const users = {
    findByEmail: jest.fn(),
    findByUsername: jest.fn(),
    registerMedical: jest.fn(),
  };
  const passwords = { compare: jest.fn() };
  const sessions = { issue: jest.fn(), publicAccount: jest.fn() };
  const redis = { incrementWithExpiry: jest.fn(), delStrict: jest.fn() };
  const service = new AuthService(
    users as unknown as UsersService,
    passwords as unknown as PasswordService,
    sessions as unknown as SessionService,
    redis as unknown as RedisService,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    users.findByEmail.mockResolvedValue({ ...user });
    users.findByUsername.mockResolvedValue({ ...user });
    passwords.compare.mockResolvedValue(true);
    redis.incrementWithExpiry.mockResolvedValue(1);
    sessions.issue.mockResolvedValue({ accessToken: 'token' });
  });
  it.each([
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.MANAGER,
    UserRole.STAFF,
  ])('permits active internal role %s', async (role) => {
    users.findByEmail.mockResolvedValue({ ...user, role });
    await service.login(' STAFF@test.local ', 'password');
    expect(users.findByEmail).toHaveBeenCalledWith('staff@test.local');
    expect(sessions.issue).toHaveBeenCalledWith(AccountType.STAFF, user.id, 0);
  });
  it.each([UserRole.USER, UserRole.GUEST])(
    'never authenticates legacy patient role %s in users',
    async (role) => {
      users.findByEmail.mockResolvedValue({ ...user, role });
      await expect(
        service.login(user.email, 'password'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(sessions.issue).not.toHaveBeenCalled();
    },
  );
  it('supports internal usernames', async () => {
    await service.login(' Doctor.Nguyen ', 'password');
    expect(users.findByUsername).toHaveBeenCalledWith('doctor.nguyen');
  });
  it('rejects wrong passwords and OAuth-only legacy staff records', async () => {
    passwords.compare.mockResolvedValue(false);
    await expect(service.login(user.email, 'wrong')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    users.findByEmail.mockResolvedValue({ ...user, password: null });
    await expect(service.login(user.email, 'password')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.issue).not.toHaveBeenCalled();
  });
  it('limits password guesses before issuing any session', async () => {
    redis.incrementWithExpiry.mockResolvedValue(11);
    await expect(service.login(user.email, 'password')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(users.findByEmail).not.toHaveBeenCalled();
  });
  it('creates internal accounts without creating a session for the new employee', async () => {
    users.registerMedical.mockResolvedValue(user);
    await service.registerMedical({
      email: user.email,
      password: 'Password123',
      fullName: 'New Staff',
    });
    expect(sessions.issue).not.toHaveBeenCalled();
    expect(sessions.publicAccount).toHaveBeenCalledWith(
      user,
      AccountType.STAFF,
    );
  });
});
