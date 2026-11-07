import { PhonePasswordResetService } from './phone-password-reset.service';
import { PatientAccount } from './entities/patient-account.entity';

describe('Phone password recovery', () => {
  const account = { id: 'patient', phone: '0901234567', authVersion: 2 };
  let state: Map<string, string>;
  let redis: any;
  let sms: any;
  let accounts: any;
  let sessions: any;
  let service: PhonePasswordResetService;
  beforeEach(() => {
    state = new Map();
    redis = {
      incrementWithExpiry: jest.fn().mockResolvedValue(1),
      getTTL: jest.fn().mockResolvedValue(42),
      setStrict: jest.fn(async (key, value) => {
        state.set(key, value);
      }),
      getStrict: jest.fn(async (key) => state.get(key)),
      delStrict: jest.fn(async (key) => state.delete(key)),
      compareAndSetStrict: jest.fn(async (key, expected, replacement) => {
        if (state.get(key) !== expected) return false;
        if (replacement === null) state.delete(key);
        else state.set(key, replacement);
        return true;
      }),
    };
    sms = {
      assertConfigured: jest.fn(),
      digest: (s: string) => `digest:${s}`,
      send: jest.fn().mockResolvedValue('VE' + 'b'.repeat(32)),
      check: jest.fn(
        async (sid, code) => sid === 'VE' + 'b'.repeat(32) && code === '123456',
      ),
    };
    accounts = {
      find: jest.fn().mockResolvedValue([account]),
      findOne: jest.fn().mockResolvedValue(account),
      update: jest.fn(),
    };
    const manager = {
      getRepository: (entity) =>
        entity === PatientAccount ? accounts : { update: jest.fn() },
    };
    const db: any = { ...manager, transaction: (fn) => fn(manager) };
    sessions = { revoke: jest.fn() };
    service = new PhonePasswordResetService(
      db,
      redis,
      sms,
      { hash: jest.fn().mockResolvedValue('hashed') } as any,
      sessions,
    );
  });
  it('starts Verify, stores its SID for five minutes and consumes the challenge once', async () => {
    const result = await service.request('+84901234567', 'ip');
    const otp = '123456';
    expect(sms.send.mock.calls[0][1]).toBeInstanceOf(Date);
    expect([...state.values()][0]).toContain('verificationSid');
    expect(JSON.parse([...state.values()][0])).not.toHaveProperty('otp');
    expect(sms.send.mock.calls[0][0]).toBe('0901234567');
    expect(redis.setStrict.mock.calls[0][2]).toBe(300);
    await service.reset(result.challengeId, otp, 'password', 'ip');
    expect(accounts.update).toHaveBeenCalledWith(
      'patient',
      expect.objectContaining({ password: 'hashed', authVersion: 3 }),
    );
    expect(sessions.revoke).toHaveBeenCalled();
    await expect(
      service.reset(result.challengeId, otp, 'password', 'ip'),
    ).rejects.toThrow();
  });
  it('reports the remaining wait and allows requests once the limit expires', async () => {
    redis.incrementWithExpiry.mockResolvedValueOnce(21);
    const error = await service
      .request(account.phone, 'ip')
      .catch((err) => err);
    expect(error.getResponse()).toEqual({
      message: 'Đã vượt quá số lần thử. Vui lòng thử lại sau 42 giây.',
      retryAfter: 42,
    });
    expect(redis.getTTL).toHaveBeenCalledWith(
      'auth:patient:phone-reset:request:ip:digest:ip',
    );
    expect(sms.send).not.toHaveBeenCalled();
    // Redis starts a new counter after the existing key expires.
    await expect(service.request(account.phone, 'ip')).resolves.toHaveProperty(
      'challengeId',
    );
    expect(sms.send).toHaveBeenCalledTimes(1);
  });
  it('locks the challenge after five incorrect guesses', async () => {
    const result = await service.request(account.phone);
    const otp = '123456';
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++)
      await expect(
        service.reset(result.challengeId, wrong, 'password'),
      ).rejects.toThrow();
    await expect(
      service.reset(result.challengeId, otp, 'password'),
    ).rejects.toThrow();
    expect(accounts.update).not.toHaveBeenCalled();
  });
  it('returns a challenge without sending to an unknown number', async () => {
    accounts.find.mockResolvedValue([]);
    expect(await service.request(account.phone)).toHaveProperty('challengeId');
    expect(sms.send).not.toHaveBeenCalled();
  });
  it('rejects changed account credentials and expired challenges', async () => {
    const result = await service.request(account.phone);
    const otp = '123456';
    accounts.findOne.mockResolvedValue({ ...account, authVersion: 3 });
    await expect(
      service.reset(result.challengeId, otp, 'password'),
    ).rejects.toThrow();
    expect(accounts.update).not.toHaveBeenCalled();
    state.clear();
    await expect(
      service.reset(result.challengeId, otp, 'password'),
    ).rejects.toThrow();
  });
});
