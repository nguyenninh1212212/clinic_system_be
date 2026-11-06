import { SocialPhoneRegistrationService } from '../patient_accounts/social-phone-registration.service';
import { PhonePasswordResetService } from '../patient_accounts/phone-password-reset.service';
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Server } from 'node:http';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AccountType } from 'src/core/identity/account-type';
import { SessionService } from 'src/core/identity/session.service';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { PatientAccountsService } from '../patient_accounts/patient-accounts.service';
import { AuthService } from './auth.service';
import { SocialAuthService } from './social-auth.service';
import { MedicalAuthController } from './medical-auth.controller';
import { PatientAuthController } from './patient-auth.controller';

jest.mock('./auth.service', () => ({ AuthService: class {} }));
jest.mock('../patient_accounts/patient-accounts.service', () => ({
  PatientAccountsService: class {},
}));
describe('Separate authentication APIs', () => {
  let app: INestApplication<Server>;
  const staff = {
    login: jest.fn(),
    registerMedical: jest.fn(),
    refreshToken: jest.fn(),
    logout: jest.fn(),
    getCurrentUser: jest.fn(),
  };
  const patients = {
    login: jest.fn(),
    register: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    me: jest.fn(),
  };
  const staffSession = {
    accessToken: 'staff-access',
    refreshToken: 'staff-refresh',
    user: { id: 'staff', accountType: 'STAFF', role: 'STAFF' },
  };
  const patientSession = {
    accessToken: 'patient-access',
    refreshToken: 'patient-refresh',
    user: { id: 'patient', accountType: 'PATIENT', role: 'USER' },
  };
  const registration = {
    email: 'patient@test.local',
    phone: '0901234567',
    password: 'Password123',
    fullName: 'Patient',
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [MedicalAuthController, PatientAuthController],
      providers: [
        { provide: SocialPhoneRegistrationService, useValue: {} },
        { provide: PhonePasswordResetService, useValue: {} },
        { provide: AuthService, useValue: staff },
        { provide: PatientAccountsService, useValue: patients },
        { provide: SocialAuthService, useValue: {} },
        {
          provide: RedisService,
          useValue: {
            setStrict: jest.fn(),
            getStrict: jest.fn(),
            compareAndSetStrict: jest.fn(),
          },
        },
        {
          provide: SessionService,
          useValue: {
            authenticate: async (token: string, types: AccountType[]) => {
              const type =
                token === 'PATIENT' ? AccountType.PATIENT : AccountType.STAFF;
              if (!types.includes(type)) throw new UnauthorizedException();
              return {
                id: token,
                sub: token,
                accountType: type,
                role: type === AccountType.PATIENT ? 'USER' : token,
              };
            },
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    staff.login.mockResolvedValue(staffSession);
    patients.login.mockResolvedValue(patientSession);
    patients.register.mockResolvedValue(patientSession);
    staff.registerMedical.mockResolvedValue(staffSession.user);
    staff.refreshToken.mockResolvedValue({ accessToken: 'fresh-staff' });
    patients.refresh.mockResolvedValue({ accessToken: 'fresh-patient' });
  });
  it.each(['staff', 'medical'])(
    'staff password login uses its own cookie at %s',
    async (path) => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/auth/${path}/login`)
        .send({ identifier: 'staff@test.local', password: 'Password123' })
        .expect(200);
      expect(response.headers['set-cookie'][0]).toMatch(/^staffRefreshToken=/);
      expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
      expect(response.body).not.toHaveProperty('refreshToken');
      expect(patients.login).not.toHaveBeenCalled();
    },
  );
  it.each(['patient', 'patients'])(
    'patient login uses patient cookie at %s',
    async (path) => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/auth/${path}/login`)
        .send({
          identifier: registration.email,
          password: registration.password,
        })
        .expect(200);
      expect(response.headers['set-cookie'][0]).toMatch(
        /^patientRefreshToken=/,
      );
      expect(staff.login).not.toHaveBeenCalled();
    },
  );
  it('patient registration cannot provide an account type or role override', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/patients/register')
      .send({ ...registration, accountType: 'STAFF', role: 'SUPER_ADMIN' })
      .expect(400);
    expect(patients.register).not.toHaveBeenCalled();
  });
  it('creates only a patient account on public registration', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/patients/register')
      .send(registration)
      .expect(201);
    expect(patients.register).toHaveBeenCalled();
    expect(staff.registerMedical).not.toHaveBeenCalled();
  });
  it('requires a phone number but permits registration without email', async () => {
    const { phone: _phone, ...missingPhone } = registration;
    await request(app.getHttpServer())
      .post('/api/v1/auth/patients/register')
      .send(missingPhone)
      .expect(400);
    expect(patients.register).not.toHaveBeenCalled();

    const { email: _email, ...phoneOnly } = registration;
    await request(app.getHttpServer())
      .post('/api/v1/auth/patients/register')
      .send(phoneOnly)
      .expect(201);
    expect(patients.register).toHaveBeenCalledWith(
      expect.objectContaining({ phone: registration.phone }),
      expect.anything(),
    );
  });
  it('there is no public staff registration', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/staff/register')
      .send(registration)
      .expect(401);
    expect(staff.registerMedical).not.toHaveBeenCalled();
  });
  it.each(['STAFF', 'MANAGER'])(
    'denies account provisioning by %s',
    async (role) => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/staff/register')
        .set('Authorization', `Bearer ${role}`)
        .send(registration)
        .expect(403);
    },
  );
  it.each(['ADMIN', 'SUPER_ADMIN'])(
    'allows account provisioning by %s without changing its cookie',
    async (role) => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/staff/register')
        .set('Authorization', `Bearer ${role}`)
        .send(registration)
        .expect(201);
      expect(response.headers['set-cookie']).toBeUndefined();
    },
  );
  it('rejects patient JWTs for staff APIs and staff JWTs for patient self-management', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/auth/staff/me')
      .set('Authorization', 'Bearer PATIENT')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/patients/me')
      .set('Authorization', 'Bearer ADMIN')
      .expect(401);
  });
  it.each(['staff', 'medical'])(
    'has no Google/Facebook endpoints for %s',
    async (path) => {
      for (const provider of ['google', 'facebook']) {
        await request(app.getHttpServer())
          .get(`/api/v1/auth/${path}/${provider}`)
          .expect(404);
        await request(app.getHttpServer())
          .get(`/api/v1/auth/${path}/${provider}/callback`)
          .expect(404);
      }
      expect(staff.login).not.toHaveBeenCalled();
    },
  );
  it('refresh endpoints select their own cookies even when both are present', async () => {
    const cookie =
      'staffRefreshToken=staff-token; patientRefreshToken=patient-token';
    await request(app.getHttpServer())
      .post('/api/v1/auth/staff/refresh')
      .set('Cookie', cookie)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/patients/refresh')
      .set('Cookie', cookie)
      .expect(200);
    expect(staff.refreshToken).toHaveBeenCalledWith('staff-token');
    expect(patients.refresh).toHaveBeenCalledWith('patient-token');
  });
  it('staff logout only clears the staff refresh cookie', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/staff/logout')
      .set(
        'Cookie',
        'staffRefreshToken=staff-token; patientRefreshToken=patient-token',
      )
      .expect(200);
    expect(staff.logout).toHaveBeenCalledWith('staff-token');
    expect(response.headers['set-cookie'][0]).toMatch(/^staffRefreshToken=/);
    expect(String(response.headers['set-cookie'])).not.toContain(
      'patientRefreshToken=',
    );
  });
  it('validates nested doctor profile and prevents choosing an arbitrary user ID', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/staff/register')
      .set('Authorization', 'Bearer ADMIN')
      .send({
        ...registration,
        doctor: { licenseNumber: 'BS123', degree: 'MD', userId: 'other-user' },
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/auth/staff/register')
      .set('Authorization', 'Bearer ADMIN')
      .send({ ...registration, doctor: {} })
      .expect(400);
    expect(staff.registerMedical).not.toHaveBeenCalled();
  });
});
