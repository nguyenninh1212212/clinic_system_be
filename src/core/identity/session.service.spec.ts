import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { RedisService } from '../cache/redis-cache.service';
import { AccountType } from './account-type';
import { SessionService } from './session.service';
import { MemoryRedis } from '../../../test/helpers/memory-redis';

describe('Typed sessions and token use', () => {
  const jwt = new JwtService();
  let redis: MemoryRedis;
  let service: SessionService;
  const account = {
    id: 'shared-id',
    email: 'staff@test.local',
    fullName: 'Staff',
    role: 'STAFF',
    isActive: true,
    authVersion: 0,
  };
  let currentAccount = { ...account };
  const previousSecret = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = 'unit-test-session-secret';
  });
  afterAll(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  beforeEach(() => {
    currentAccount = { ...account };
    redis = new MemoryRedis();
    const repository = {
      findOne: jest.fn(async () => currentAccount),
      findOneBy: jest.fn(async () => currentAccount),
    };
    const source = { getRepository: () => repository };
    service = new SessionService(jwt, redis, source as unknown as DataSource);
  });
  it('uses server account type, sub and token-use claims', async () => {
    const session = await service.issue(AccountType.STAFF, account.id);
    const claims = jwt.decode(session.accessToken);
    expect(claims).toMatchObject({
      sub: account.id,
      id: account.id,
      accountType: 'STAFF',
      tokenUse: 'ACCESS',
    });
    await expect(
      service.authenticate(session.refreshToken, [AccountType.STAFF]),
    ).rejects.toThrow();
    await expect(
      service.refresh(session.accessToken, AccountType.STAFF),
    ).rejects.toThrow();
    await expect(
      service.authenticate(session.accessToken, [AccountType.PATIENT]),
    ).rejects.toThrow();
  });
  it('reloads current roles rather than trusting signed stale privilege claims', async () => {
    const session = await service.issue(AccountType.STAFF, account.id);
    currentAccount.role = 'MANAGER';
    expect(
      (await service.authenticate(session.accessToken, [AccountType.STAFF]))
        .role,
    ).toBe('MANAGER');
  });
  it('rejects password-version changes even if a Redis session is still present', async () => {
    const session = await service.issue(AccountType.STAFF, account.id);
    currentAccount.authVersion++;
    await expect(
      service.authenticate(session.accessToken, [AccountType.STAFF]),
    ).rejects.toThrow();
    await expect(
      service.refresh(session.refreshToken, AccountType.STAFF),
    ).rejects.toThrow();
  });
  it('rejects legacy tokens and forged id/sub combinations', async () => {
    const legacy = await jwt.signAsync(
      { id: account.id, role: 'ADMIN', sessionId: 'old' },
      { secret: process.env.JWT_SECRET },
    );
    await expect(
      service.authenticate(legacy, [AccountType.STAFF]),
    ).rejects.toThrow();
    const session = await service.issue(AccountType.STAFF, account.id);
    const claims = jwt.decode(session.accessToken);
    const modified = await jwt.signAsync(
      { ...claims, sub: 'other-id' },
      { secret: process.env.JWT_SECRET },
    );
    await expect(
      service.authenticate(modified, [AccountType.STAFF]),
    ).rejects.toThrow();
  });
  it('stores a digest rather than the refresh token', async () => {
    const session = await service.issue(AccountType.PATIENT, account.id);
    const stored = redis.data.get(
      service.key(AccountType.PATIENT, account.id),
    )!;
    expect(stored).not.toContain(session.refreshToken);
  });
  it('the latest login revokes old access and refresh tokens', async () => {
    const old = await service.issue(AccountType.STAFF, account.id);
    const current = await service.issue(AccountType.STAFF, account.id);
    await expect(
      service.authenticate(old.accessToken, [AccountType.STAFF]),
    ).rejects.toThrow();
    await expect(
      service.refresh(old.refreshToken, AccountType.STAFF),
    ).rejects.toThrow();
    await expect(
      service.authenticate(current.accessToken, [AccountType.STAFF]),
    ).resolves.toMatchObject({ id: account.id });
  });
  it('Redis read failures fail closed', async () => {
    const session = await service.issue(AccountType.STAFF, account.id);
    jest
      .spyOn(redis, 'getStrict')
      .mockRejectedValue(new Error('Redis unavailable'));
    await expect(
      service.authenticate(session.accessToken, [AccountType.STAFF]),
    ).rejects.toThrow();
  });
});
