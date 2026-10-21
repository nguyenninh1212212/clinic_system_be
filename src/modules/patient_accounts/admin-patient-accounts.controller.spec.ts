import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AccountType } from '../../core/identity/account-type';
import { SessionService } from '../../core/identity/session.service';
import { AdminPatientAccountsController } from './admin-patient-accounts.controller';
import { AdminPatientAccountsService } from './admin-patient-accounts.service';

describe('Patient account administration HTTP API', () => {
  let app: INestApplication<Server>;
  const id = randomUUID();
  const staffId = randomUUID();
  const service = {
    list: jest.fn(),
    detail: jest.fn(),
    update: jest.fn(),
    revokeSessions: jest.fn(),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminPatientAccountsController],
      providers: [
        { provide: AdminPatientAccountsService, useValue: service },
        {
          provide: SessionService,
          useValue: {
            authenticate: async (
              token: string,
              types: readonly AccountType[],
            ) => {
              const accountType =
                token === 'PATIENT' ? AccountType.PATIENT : AccountType.STAFF;
              if (!types.includes(accountType))
                throw new UnauthorizedException();
              return { id: staffId, accountType, role: token };
            },
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    service.list.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
    service.detail.mockResolvedValue({ id, accountType: 'PATIENT' });
    service.update.mockResolvedValue({ id, fullName: 'Name', isActive: false });
    service.revokeSessions.mockResolvedValue({ message: 'Revoked' });
  });
  const base = '/api/v1/patient-accounts';
  it('requires a verified staff access token', async () => {
    await request(app.getHttpServer()).get(base).expect(401);
    expect(service.list).not.toHaveBeenCalled();
  });
  it.each(['PATIENT', 'STAFF', 'MANAGER'])(
    'rejects %s on every administration endpoint',
    async (role) => {
      const expected = role === 'PATIENT' ? 401 : 403;
      await request(app.getHttpServer())
        .get(base)
        .set('Authorization', `Bearer ${role}`)
        .expect(expected);
      await request(app.getHttpServer())
        .get(`${base}/${id}`)
        .set('Authorization', `Bearer ${role}`)
        .expect(expected);
      await request(app.getHttpServer())
        .patch(`${base}/${id}`)
        .set('Authorization', `Bearer ${role}`)
        .send({ isActive: false })
        .expect(expected);
      await request(app.getHttpServer())
        .post(`${base}/${id}/revoke-sessions`)
        .set('Authorization', `Bearer ${role}`)
        .expect(expected);
      expect(service.update).not.toHaveBeenCalled();
      expect(service.revokeSessions).not.toHaveBeenCalled();
    },
  );
  it.each(['ADMIN', 'SUPER_ADMIN'])(
    'allows %s to filter accounts and preserves false values',
    async (role) => {
      await request(app.getHttpServer())
        .get(`${base}?page=2&limit=5&isActive=false&provider=GOOGLE&search=abc`)
        .set('Authorization', `Bearer ${role}`)
        .expect(200);
      expect(service.list).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 2,
          limit: 5,
          isActive: false,
          provider: 'GOOGLE',
          search: 'abc',
        }),
      );
    },
  );
  it.each([
    'page=0',
    'limit=101',
    'isActive=wrong',
    'provider=INTERNAL',
    'role=ADMIN',
  ])('rejects invalid query %s', async (query) => {
    await request(app.getHttpServer())
      .get(`${base}?${query}`)
      .set('Authorization', 'Bearer ADMIN')
      .expect(400);
    expect(service.list).not.toHaveBeenCalled();
  });
  it('validates account UUIDs', async () => {
    await request(app.getHttpServer())
      .get(`${base}/not-a-uuid`)
      .set('Authorization', 'Bearer ADMIN')
      .expect(400);
    expect(service.detail).not.toHaveBeenCalled();
  });
  it('trims the name and uses the authenticated administrator identity for auditing', async () => {
    await request(app.getHttpServer())
      .patch(`${base}/${id}`)
      .set('Authorization', 'Bearer ADMIN')
      .send({ fullName: ' Name ', isActive: false })
      .expect(200);
    expect(service.update).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ fullName: 'Name', isActive: false }),
      staffId,
    );
  });
  it.each([
    'password',
    'email',
    'phone',
    'role',
    'authVersion',
    'patientAccountId',
    'accountType',
  ])('rejects an override of %s', async (field) => {
    await request(app.getHttpServer())
      .patch(`${base}/${id}`)
      .set('Authorization', 'Bearer ADMIN')
      .send({ fullName: 'Name', [field]: 'override' })
      .expect(400);
    expect(service.update).not.toHaveBeenCalled();
  });
  it.each([{ fullName: '   ' }, { isActive: 'false' }])(
    'rejects malformed account updates',
    async (dto) => {
      await request(app.getHttpServer())
        .patch(`${base}/${id}`)
        .set('Authorization', 'Bearer ADMIN')
        .send(dto)
        .expect(400);
      expect(service.update).not.toHaveBeenCalled();
    },
  );
  it('lets an administrator revoke sessions using a server-side identity', async () => {
    await request(app.getHttpServer())
      .post(`${base}/${id}/revoke-sessions`)
      .set('Authorization', 'Bearer SUPER_ADMIN')
      .send({})
      .expect(200);
    expect(service.revokeSessions).toHaveBeenCalledWith(id, staffId);
  });
  it('does not provide permanent deletion of patient identities', async () => {
    await request(app.getHttpServer())
      .delete(`${base}/${id}`)
      .set('Authorization', 'Bearer SUPER_ADMIN')
      .expect(404);
  });
});
