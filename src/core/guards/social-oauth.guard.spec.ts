import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthGuard } from '@nestjs/passport';
import cookieParser from 'cookie-parser';
import type { Server } from 'node:http';
import request from 'supertest';
import { FacebookOAuthGuard, GoogleOAuthGuard } from './social-oauth.guard';

@Controller('auth/patients')
class OAuthTestController {
  @Get('google/callback')
  @UseGuards(GoogleOAuthGuard)
  google() {
    return { authenticated: true };
  }
  @Get('facebook/callback')
  @UseGuards(FacebookOAuthGuard)
  facebook() {
    return { authenticated: true };
  }
}

describe('Social OAuth state failure redirect', () => {
  let app: INestApplication;
  const envKeys = [
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'FACEBOOK_APP_ID',
    'FACEBOOK_APP_SECRET',
    'PATIENT_FRONTEND_URL',
  ] as const;
  const savedEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const googlePassport = jest.spyOn(
    AuthGuard('patient-google').prototype,
    'canActivate',
  );
  const facebookPassport = jest.spyOn(
    AuthGuard('patient-facebook').prototype,
    'canActivate',
  );

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OAuthTestController],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    // Real HTTP verifies that returning false after redirect does not send a JSON error.
    await app.listen(0, '127.0.0.1');
  });
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'test-client';
    process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
    process.env.FACEBOOK_APP_ID = 'test-client';
    process.env.FACEBOOK_APP_SECRET = 'test-secret';
    process.env.PATIENT_FRONTEND_URL = 'https://patient.example.test/';
    googlePassport.mockReset().mockResolvedValue(true);
    facebookPassport.mockReset().mockResolvedValue(true);
  });
  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
    for (const key of envKeys) {
      const value = savedEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it.each(['google', 'facebook'])(
    'redirects %s callback to login and clears the state cookie on mismatch',
    async (provider) => {
      const result = await request(app.getHttpServer() as Server)
        .get(
          `/api/v1/auth/patients/${provider}/callback?code=test-code&state=wrong&redirect=https://untrusted.test`,
        )
        .set('Cookie', `patient_oauth_state_${provider}=expected`)
        .expect(302);
      expect(result.headers.location).toBe(
        'https://patient.example.test/login?error=oauth_state_invalid',
      );
      expect(result.headers['set-cookie']).toEqual(
        expect.arrayContaining([
          expect.stringContaining(`patient_oauth_state_${provider}=;`),
        ]),
      );
      expect(result.type).not.toBe('application/json');
      expect(googlePassport).not.toHaveBeenCalled();
      expect(facebookPassport).not.toHaveBeenCalled();
    },
  );

  it.each(['google', 'facebook'])(
    'redirects %s when the cookie is missing instead of completing login',
    async (provider) => {
      await request(app.getHttpServer() as Server)
        .get(
          `/api/v1/auth/patients/${provider}/callback?code=test-code&state=expected`,
        )
        .expect(302)
        .expect(
          'Location',
          'https://patient.example.test/login?error=oauth_state_invalid',
        );
      expect(googlePassport).not.toHaveBeenCalled();
      expect(facebookPassport).not.toHaveBeenCalled();
    },
  );

  it('returns an OAuth-link state failure to the patient profile instead of login', async () => {
    const result = await request(app.getHttpServer() as Server)
      .get('/api/v1/auth/patients/google/callback?code=test-code&state=wrong')
      .set(
        'Cookie',
        'patient_oauth_state_google=expected; patient_oauth_link_google=opaque-intent',
      )
      .expect(302);
    expect(result.headers.location).toBe(
      'https://patient.example.test/patient/profiles?oauth_link=error&provider=google',
    );
    expect(result.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringContaining('patient_oauth_link_google=;'),
      ]),
    );
    expect(googlePassport).not.toHaveBeenCalled();
  });

  it.each(['google', 'facebook'])(
    'continues passport authentication for a valid %s state',
    async (provider) => {
      await request(app.getHttpServer() as Server)
        .get(
          `/api/v1/auth/patients/${provider}/callback?code=test-code&state=expected`,
        )
        .set('Cookie', `patient_oauth_state_${provider}=expected`)
        .expect(200);
      expect(
        provider === 'google' ? googlePassport : facebookPassport,
      ).toHaveBeenCalledTimes(1);
    },
  );

  it('uses the local patient portal by default', async () => {
    delete process.env.PATIENT_FRONTEND_URL;
    await request(app.getHttpServer() as Server)
      .get('/api/v1/auth/patients/google/callback?code=test-code')
      .expect(302)
      .expect(
        'Location',
        'http://localhost:3001/login?error=oauth_state_invalid',
      );
  });

  it('rejects repeated state parameters even if one matches', async () => {
    await request(app.getHttpServer() as Server)
      .get(
        '/api/v1/auth/patients/google/callback?code=test-code&state=expected&state=other',
      )
      .set('Cookie', 'patient_oauth_state_google=expected')
      .expect(302);
    expect(googlePassport).not.toHaveBeenCalled();
  });
});
