import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Server } from 'node:http';
import request from 'supertest';
import { AccountType } from '../../core/identity/account-type';
import { SessionService } from '../../core/identity/session.service';
import { PatientIdentityLinkService } from './patient-identity-link.service';
import { UserPatientAccessController } from './user-patient-access.controller';
import { UserPatientAccessService } from './user-patient-access.service';

describe('Patient self-service identity HTTP APIs', () => {
  let app: INestApplication<Server>;
  const patientId = randomUUID();
  const challengeId = randomUUID();
  const link = { request: jest.fn(), confirm: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UserPatientAccessController],
      providers: [
        { provide: UserPatientAccessService, useValue: {} },
        { provide: PatientIdentityLinkService, useValue: link },
        {
          provide: SessionService,
          useValue: {
            authenticate: async (token: string, types: AccountType[]) => {
              const accountType =
                token === 'PATIENT' ? AccountType.PATIENT : AccountType.STAFF;
              if (!types.includes(accountType))
                throw new UnauthorizedException();
              return { id: patientId, accountType };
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
    link.request.mockResolvedValue({
      challengeId,
      expiresAt: new Date(),
      message: 'Accepted',
    });
    link.confirm.mockResolvedValue({
      patientAccountId: patientId,
      status: 'ACTIVE',
      relationship: 'SELF',
    });
  });
  const root = '/api/v1/patient-profile-access/identity';
  it('requires authentication before requesting an OTP', async () => {
    await request(app.getHttpServer())
      .post(`${root}/request-otp`)
      .send({ identityNumber: '123456789012' })
      .expect(401);
    expect(link.request).not.toHaveBeenCalled();
  });
  it.each(['request-otp', 'confirm'])(
    'rejects a staff token on %s',
    async (endpoint) => {
      await request(app.getHttpServer())
        .post(`${root}/${endpoint}`)
        .set('Authorization', 'Bearer STAFF')
        .send({})
        .expect(401);
      expect(link.request).not.toHaveBeenCalled();
      expect(link.confirm).not.toHaveBeenCalled();
    },
  );
  it('only accepts identityNumber and resolves the patient actor server-side', async () => {
    await request(app.getHttpServer())
      .post(`${root}/request-otp`)
      .set('Authorization', 'Bearer PATIENT')
      .send({ identityNumber: ' 123456789012 ' })
      .expect(202);
    expect(link.request).toHaveBeenCalledWith(
      '123456789012',
      { id: patientId, accountType: AccountType.PATIENT },
      expect.any(String),
    );
  });
  it.each([
    'phone',
    'patientAccountId',
    'patientId',
    'accountType',
    'accessLevel',
    'relationship',
  ])('rejects a client override of %s', async (field) => {
    await request(app.getHttpServer())
      .post(`${root}/request-otp`)
      .set('Authorization', 'Bearer PATIENT')
      .send({ identityNumber: '123456789012', [field]: 'override' })
      .expect(400);
    expect(link.request).not.toHaveBeenCalled();
  });
  it('confirms the challenge without accepting an account id or phone', async () => {
    await request(app.getHttpServer())
      .post(`${root}/confirm`)
      .set('Authorization', 'Bearer PATIENT')
      .send({ challengeId, otp: '012345' })
      .expect(200);
    expect(link.confirm).toHaveBeenCalledWith(
      challengeId,
      '012345',
      { id: patientId, accountType: AccountType.PATIENT },
      expect.any(String),
    );
  });
  it.each(['12345', '1234567', 'abcdef', 123456])(
    'rejects malformed OTP %s',
    async (otp) => {
      await request(app.getHttpServer())
        .post(`${root}/confirm`)
        .set('Authorization', 'Bearer PATIENT')
        .send({ challengeId, otp })
        .expect(400);
      expect(link.confirm).not.toHaveBeenCalled();
    },
  );
});
