import { Response, Request } from 'express';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { PatientAccountsService } from '../patient_accounts/patient-accounts.service';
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
    const controller = new PatientAuthController(
      accounts as unknown as PatientAccountsService,
      {} as SocialAuthService,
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
});
