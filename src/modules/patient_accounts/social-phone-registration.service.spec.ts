import { SocialPhoneRegistrationService } from './social-phone-registration.service';
import { AuthProvider } from '../../core/enums/commom.enum';

describe('Social registration requires phone verification', () => {
  const profile = {
    provider: AuthProvider.GOOGLE,
    providerId: 'google-id',
    email: 'patient@example.com',
    emailVerified: true,
  };
  let state: Map<string, string>;
  let sms: any;
  let accounts: any;
  let service: SocialPhoneRegistrationService;
  beforeEach(() => {
    state = new Map();
    const redis: any = {
      incrementWithExpiry: jest.fn().mockResolvedValue(1),
      setStrict: jest.fn(async (key, value) => {
        state.set(key, value);
      }),
      getStrict: jest.fn(async (key) => state.get(key)),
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
      socialPhoneRequired: jest.fn().mockResolvedValue(true),
      loginWithSocialProfile: jest
        .fn()
        .mockResolvedValue({ accessToken: 'session' }),
    };
    service = new SocialPhoneRegistrationService(redis, sms, accounts);
  });
  it('does not create an account or session before OTP verification', async () => {
    const intent = (await service.begin(profile))!;
    expect(accounts.loginWithSocialProfile).not.toHaveBeenCalled();
    await expect(service.complete(intent, '123456')).rejects.toThrow();
    await service.request(intent, '+84901234567');
    expect(accounts.loginWithSocialProfile).not.toHaveBeenCalled();
    const otp = '123456';
    await expect(service.complete(intent, otp)).resolves.toEqual({
      accessToken: 'session',
    });
    expect(accounts.loginWithSocialProfile).toHaveBeenCalledWith(
      profile,
      '0901234567',
    );
    await expect(service.complete(intent, otp)).rejects.toThrow();
  });
  it('rejects invalid phone numbers without sending OTP', async () => {
    const intent = (await service.begin(profile))!;
    await expect(service.request(intent, 'invalid')).rejects.toThrow();
    expect(sms.send).not.toHaveBeenCalled();
  });
  it('locks after five incorrect OTPs and never creates the account', async () => {
    const intent = (await service.begin(profile))!;
    await service.request(intent, '0901234567');
    const otp = '123456';
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++)
      await expect(service.complete(intent, wrong)).rejects.toThrow();
    await expect(service.complete(intent, otp)).rejects.toThrow();
    expect(accounts.loginWithSocialProfile).not.toHaveBeenCalled();
  });
  it('allows existing accounts with phone numbers to use the normal login flow', async () => {
    accounts.socialPhoneRequired.mockResolvedValue(false);
    expect(await service.begin(profile)).toBeNull();
    expect(state.size).toBe(0);
  });
});
