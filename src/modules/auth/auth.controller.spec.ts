import { Response, Request } from 'express';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { PatientAccountsService } from '../patient_accounts/patient-accounts.service';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { PatientAuthController } from './patient-auth.controller';
import { SocialAuthService } from './social-auth.service';

jest.mock('../patient_accounts/patient-accounts.service', () => ({
  PatientAccountsService: class {},
}));
describe('Patient OAuth callback response', () => {
  it('sets only the patient refresh cookie and puts only the access token in the URL fragment', async () => {
    const accounts = {
      loginWithSocialProfile: jest.fn().mockResolvedValue({
        accessToken: 'patient-access',
        refreshToken: 'private-refresh',
        user: { id: 'patient' },
      }),
    };
    const redis = {
      setStrict: jest.fn(),
      getStrict: jest.fn(),
      compareAndSetStrict: jest.fn(),
    };
    const controller = new PatientAuthController(
      accounts as unknown as PatientAccountsService,
      {} as SocialAuthService,
      redis as unknown as RedisService,
      {} as any,
      { begin: jest.fn().mockResolvedValue(null) } as any,
    );
    const res = { cookie: jest.fn(), redirect: jest.fn() };
    const profile = {
      provider: AuthProvider.GOOGLE,
      providerId: 'verified-google-subject',
    };
    await controller.googleCallback(
      { user: profile } as unknown as Omit<Request, 'user'> & {
        user: typeof profile;
      },
      res as unknown as Response,
    );
    expect(accounts.loginWithSocialProfile).toHaveBeenCalledWith(profile);
    expect(res.cookie).toHaveBeenCalledWith(
      'patientRefreshToken',
      'private-refresh',
      expect.objectContaining({ httpOnly: true }),
    );
    const redirect = res.redirect.mock.calls[0][0] as string;
    expect(new URL(redirect).hash).toBe('#access_token=patient-access');
    expect(redirect).not.toContain('private-refresh');
  });

  it('creates a short-lived opaque intent before redirecting to an OAuth provider', async () => {
    const redis = {
      setStrict: jest.fn().mockResolvedValue(undefined),
      getStrict: jest.fn(),
      compareAndSetStrict: jest.fn(),
    };
    const controller = new PatientAuthController(
      {} as PatientAccountsService,
      {} as SocialAuthService,
      redis as unknown as RedisService,
      {} as any,
      { begin: jest.fn().mockResolvedValue(null) } as any,
    );
    const res = {
      cookie: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    await controller.beginProviderLink(
      'google',
      { user: { id: 'patient-1' } } as unknown as Request,
      res as unknown as Response,
    );
    const [key, serialized, ttl] = redis.setStrict.mock.calls[0];
    expect(key).toMatch(/^auth:patient:oauth-link:[a-f0-9]{64}$/);
    expect(JSON.parse(serialized)).toEqual({
      accountId: 'patient-1',
      provider: AuthProvider.GOOGLE,
    });
    expect(ttl).toBe(600);
    expect(res.cookie).toHaveBeenCalledWith(
      'patient_oauth_link_google',
      expect.stringMatching(/^[a-f0-9]{64}$/),
      expect.objectContaining({ httpOnly: true }),
    );
    expect(res.json).toHaveBeenCalledWith({
      url: '/auth/patients/google/link',
    });
  });

  it('consumes an OAuth link intent once and links it to the authenticated account', async () => {
    const intent = 'a'.repeat(64);
    const serialized = JSON.stringify({
      accountId: 'patient-1',
      provider: AuthProvider.GOOGLE,
    });
    const redis = {
      setStrict: jest.fn(),
      getStrict: jest.fn().mockResolvedValue(serialized),
      compareAndSetStrict: jest.fn().mockResolvedValue(true),
    };
    const accounts = {
      linkProvider: jest.fn().mockResolvedValue({ message: 'linked' }),
      loginWithSocialProfile: jest.fn(),
    };
    const controller = new PatientAuthController(
      accounts as unknown as PatientAccountsService,
      {} as SocialAuthService,
      redis as unknown as RedisService,
      {} as any,
      { begin: jest.fn().mockResolvedValue(null) } as any,
    );
    const res = { clearCookie: jest.fn(), redirect: jest.fn() };
    const profile = {
      provider: AuthProvider.GOOGLE,
      providerId: 'verified-google-subject',
    };
    await controller.googleCallback(
      {
        user: profile,
        cookies: { patient_oauth_link_google: intent },
      } as unknown as Omit<Request, 'user'> & { user: typeof profile },
      res as unknown as Response,
    );
    expect(redis.compareAndSetStrict).toHaveBeenCalledWith(
      `auth:patient:oauth-link:${intent}`,
      serialized,
      null,
    );
    expect(accounts.linkProvider).toHaveBeenCalledWith('patient-1', profile);
    expect(accounts.loginWithSocialProfile).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining(
        '/patient/profiles?oauth_link=success&provider=google',
      ),
    );
  });
});
