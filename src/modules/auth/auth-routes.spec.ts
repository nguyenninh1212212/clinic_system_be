import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Server } from 'node:http';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { AuthService } from './auth.service';
import { MedicalAuthController } from './medical-auth.controller';
import { PatientAuthController } from './patient-auth.controller';

jest.mock('./auth.service', () => ({ AuthService: class {} }));

describe('Separated authentication routes', () => {
  let app: INestApplication<Server>;
  const auth = {
    login: jest.fn().mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      user: { id: 'user-1' },
    }),
    register: jest.fn().mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      user: { id: 'user-1' },
    }),
    registerMedical: jest
      .fn()
      .mockResolvedValue({ id: 'staff-1', role: 'STAFF' }),
  };
  const registration = {
    email: 'user@example.com',
    password: 'Password123',
    fullName: 'User',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PatientAuthController, MedicalAuthController],
      providers: [{ provide: AuthService, useValue: auth }],
    })
      .overrideGuard(JwtGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest<{
            headers: { authorization?: string };
            user?: { role: string };
          }>();
          if (!req.headers.authorization) throw new UnauthorizedException();
          req.user = { role: req.headers.authorization.replace('Bearer ', '') };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['patients', 'PATIENT'],
    ['medical', 'MEDICAL'],
  ])('routes %s login to the correct audience', async (path, audience) => {
    await request(app.getHttpServer())
      .post(`/api/v1/auth/${path}/login`)
      .send({ identifier: '0901234567', password: 'password' })
      .expect(200);
    expect(auth.login).toHaveBeenCalledWith(
      '0901234567',
      'password',
      expect.any(Object),
      audience,
    );
  });

  it.each(['patients', 'medical'])(
    'rejects a missing identifier for %s',
    async (path) => {
      await request(app.getHttpServer())
        .post(`/api/v1/auth/${path}/login`)
        .send({ password: 'password' })
        .expect(400);
      expect(auth.login).not.toHaveBeenCalled();
    },
  );

  it('allows public patient registration and returns a session cookie', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/patients/register')
      .send(registration)
      .expect(201);
    expect(response.headers['set-cookie']).toBeDefined();
    expect(response.body).not.toHaveProperty('refreshToken');
    expect(auth.register).toHaveBeenCalled();
  });

  it('rejects a public role override', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/patients/register')
      .send({ ...registration, role: 'SUPER_ADMIN' })
      .expect(400);
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('requires authentication for medical registration', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/medical/register')
      .send(registration)
      .expect(401);
    expect(auth.registerMedical).not.toHaveBeenCalled();
  });

  it.each(['USER', 'STAFF', 'MANAGER', 'GUEST'])(
    'denies medical registration by %s',
    async (role) => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/medical/register')
        .set('Authorization', `Bearer ${role}`)
        .send(registration)
        .expect(403);
      expect(auth.registerMedical).not.toHaveBeenCalled();
    },
  );

  it.each(['ADMIN', 'SUPER_ADMIN'])(
    'allows %s to create medical staff without setting a new session cookie',
    async (role) => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/medical/register')
        .set('Authorization', `Bearer ${role}`)
        .send(registration)
        .expect(201);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(auth.registerMedical).toHaveBeenCalled();
    },
  );

  it('validates required doctor profile fields', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/medical/register')
      .set('Authorization', 'Bearer ADMIN')
      .send({ ...registration, doctor: {} })
      .expect(400);
    expect(auth.registerMedical).not.toHaveBeenCalled();
  });

  it('prevents assigning a doctor profile to an arbitrary user', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/medical/register')
      .set('Authorization', 'Bearer ADMIN')
      .send({
        ...registration,
        doctor: { licenseNumber: 'BS123', degree: 'MD', userId: 'other-user' },
      })
      .expect(400);
    expect(auth.registerMedical).not.toHaveBeenCalled();
  });

  it('accepts a valid doctor profile', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/medical/register')
      .set('Authorization', 'Bearer ADMIN')
      .send({
        ...registration,
        doctor: { licenseNumber: 'BS123', degree: 'MD' },
      })
      .expect(201);
    expect(auth.registerMedical).toHaveBeenCalledWith(
      expect.objectContaining({
        doctor: expect.objectContaining({ licenseNumber: 'BS123' }),
      }),
    );
  });

  it.each(['login', 'register'])(
    'keeps legacy patient %s aliases',
    async (action) => {
      const body =
        action === 'login'
          ? { identifier: registration.email, password: registration.password }
          : registration;
      await request(app.getHttpServer())
        .post(`/api/v1/auth/${action}`)
        .send(body)
        .expect(action === 'login' ? 200 : 201);
    },
  );
});
