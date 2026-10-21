import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, IsNull } from 'typeorm';
import { AccountActor, AccountType } from '../src/core/identity/account-type';
import { RedisService } from '../src/core/cache/redis-cache.service';
import {
  AccessStatus,
  PatientAccessLevel,
  PatientRelationship,
} from '../src/core/enums/commom.enum';
import { PatientAccount } from '../src/modules/patient_accounts/entities/patient-account.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { PatientProfileAccess } from '../src/modules/user_patient_access/entities/user-patient-access.entity';
import { PatientIdentityChallenge } from '../src/modules/user_patient_access/entities/patient-identity-challenge.entity';
import { PatientIdentityLinkService } from '../src/modules/user_patient_access/patient-identity-link.service';
import { ZaloZnsDeliveryService } from '../src/modules/user_patient_access/zalo-zns-delivery.service';
import { UserPatientAccessService } from '../src/modules/user_patient_access/user-patient-access.service';
import {
  accountTestDatabase,
  destroyAccountTestDatabase,
} from './helpers/account-test-database';
import { MemoryRedis } from './helpers/memory-redis';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));
const url = process.env.TEST_DATABASE_URL;
(url ? describe : describe.skip)(
  'Patient self-service identity linking on PostgreSQL',
  () => {
    let db: DataSource;
    let actor: AccountActor;
    let patient: Patient;
    let service: PatientIdentityLinkService;
    let zns: ZaloZnsDeliveryService;
    let send: jest.SpyInstance;
    let redis: MemoryRedis;
    const env = { ...process.env };
    beforeAll(async () => {
      db = await accountTestDatabase(url!);
    });
    afterAll(async () => {
      if (db) await destroyAccountTestDatabase(db);
      process.env = env;
    });
    beforeEach(async () => {
      jest.restoreAllMocks();
      process.env.ZALO_ZNS_ACCESS_TOKEN = 'test-oa-access-token';
      process.env.ZALO_ZNS_OTP_TEMPLATE_ID = '123456';
      process.env.ZALO_ZNS_OTP_PARAM = 'otp';
      delete process.env.ZALO_ZNS_TEMPLATE_DATA;
      process.env.PATIENT_IDENTITY_OTP_SECRET =
        'zns-test-secret-32-characters-long';
      const account = await db
        .getRepository(PatientAccount)
        .save({ fullName: 'Account' });
      actor = {
        id: account.id,
        accountType: AccountType.PATIENT,
      } as AccountActor;
      patient = await db.getRepository(Patient).save({
        fullName: 'Private clinical name',
        identityNumber: randomUUID().replaceAll('-', '').slice(0, 12),
        phone: '0901234567',
        medicalHistory: 'Never disclose before verification',
      });
      redis = new MemoryRedis();
      zns = new ZaloZnsDeliveryService();
      send = jest.spyOn(zns, 'send').mockResolvedValue(undefined);
      service = new PatientIdentityLinkService(
        db,
        redis as unknown as RedisService,
        zns,
      );
    });
    const latestOtp = (send: jest.SpyInstance): string =>
      send.mock.calls.at(-1)![1] as string;
    async function anotherActor() {
      const account = await db
        .getRepository(PatientAccount)
        .save({ fullName: 'Other' });
      return {
        id: account.id,
        accountType: AccountType.PATIENT,
      } as AccountActor;
    }
    it('only sends to the stored phone and exposes no clinical data or OTP in the response/database', async () => {
      const response = await service.request(
        patient.identityNumber,
        actor,
        '127.0.0.1',
      );
      expect(send).toHaveBeenCalledWith(
        patient.phone,
        expect.stringMatching(/^\d{6}$/),
        expect.any(Date),
      );
      expect(Object.keys(response).sort()).toEqual([
        'challengeId',
        'expiresAt',
        'message',
      ]);
      expect(JSON.stringify(response)).not.toContain(patient.phone);
      expect(JSON.stringify(response)).not.toContain(patient.fullName);
      const stored = await db
        .getRepository(PatientIdentityChallenge)
        .findOneByOrFail({ id: response.challengeId });
      expect(stored.otpDigest).toHaveLength(64);
      expect(stored.otpDigest).not.toBe(latestOtp(send));
      expect(
        await new UserPatientAccessService(db).profileIds(actor.id),
      ).toEqual([]);
      expect(
        (await db.getRepository(Patient).findOneByOrFail({ id: patient.id }))
          .patientAccountId,
      ).toBeNull();
    });
    it('links the verified owner atomically and records Zalo ZNS verification without a staff identity', async () => {
      const response = await service.request(patient.identityNumber, actor);
      const grant = await service.confirm(
        response.challengeId,
        latestOtp(send),
        actor,
      );
      expect(grant).toMatchObject({
        patientAccountId: actor.id,
        patientId: patient.id,
        status: AccessStatus.ACTIVE,
        accessLevel: PatientAccessLevel.FULL_ACCESS,
        relationship: PatientRelationship.SELF,
        verifiedByStaffId: null,
      });
      expect(
        (await db.getRepository(Patient).findOneByOrFail({ id: patient.id }))
          .patientAccountId,
      ).toBe(actor.id);
      const evidence = await db
        .getRepository(PatientIdentityChallenge)
        .findOneByOrFail({ id: response.challengeId });
      expect(evidence.verifiedAt).toBeInstanceOf(Date);
      expect(evidence.usedAt).toBeInstanceOf(Date);
      expect(
        await new UserPatientAccessService(db).profileIds(actor.id),
      ).toEqual([patient.id]);
    });
    it('does not reveal whether the identity is unknown, lacks a phone, or is already owned', async () => {
      const unknown = await service.request('000000000000', actor);
      await db
        .getRepository(Patient)
        .update(patient.id, { phone: null as unknown as string });
      const noPhone = await service.request(patient.identityNumber, actor);
      const owner = await anotherActor();
      await db.getRepository(Patient).update(patient.id, {
        phone: '0901234567',
        patientAccountId: owner.id,
        ownershipVerifiedAt: new Date(),
      });
      const owned = await service.request(patient.identityNumber, actor);
      expect(unknown.message).toBe(noPhone.message);
      expect(owned.message).toBe(unknown.message);
      expect(send).not.toHaveBeenCalled();
      expect(
        await db
          .getRepository(PatientIdentityChallenge)
          .countBy({ patientAccountId: actor.id, patientId: IsNull() }),
      ).toBeGreaterThan(0);
      await expect(
        service.confirm(owned.challengeId, '123456', actor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    it('refuses staff identities and inactive patient accounts', async () => {
      await expect(
        service.request(patient.identityNumber, {
          ...actor,
          accountType: AccountType.STAFF,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await db
        .getRepository(PatientAccount)
        .update(actor.id, { isActive: false });
      await expect(
        service.request(patient.identityNumber, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
    it('persists failed attempts and locks the challenge after five wrong codes', async () => {
      const response = await service.request(patient.identityNumber, actor);
      const otp = latestOtp(send);
      const wrong = otp === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++)
        await expect(
          service.confirm(response.challengeId, wrong, actor),
        ).rejects.toBeInstanceOf(BadRequestException);
      const challenge = await db
        .getRepository(PatientIdentityChallenge)
        .findOneByOrFail({ id: response.challengeId });
      expect(challenge.attempts).toBe(5);
      expect(challenge.usedAt).toBeInstanceOf(Date);
      await expect(
        service.confirm(response.challengeId, otp, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(
        await new UserPatientAccessService(db).profileIds(actor.id),
      ).toEqual([]);
    });
    it('binds the OTP to its requesting account and rejects replay', async () => {
      const response = await service.request(patient.identityNumber, actor);
      const otp = latestOtp(send);
      await expect(
        service.confirm(response.challengeId, otp, await anotherActor()),
      ).rejects.toBeInstanceOf(BadRequestException);
      await service.confirm(response.challengeId, otp, actor);
      await expect(
        service.confirm(response.challengeId, otp, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    it('expires the OTP after five minutes', async () => {
      const response = await service.request(patient.identityNumber, actor);
      await db
        .getRepository(PatientIdentityChallenge)
        .update(response.challengeId, {
          expiresAt: new Date(Date.now() - 1000),
        });
      await expect(
        service.confirm(response.challengeId, latestOtp(send), actor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    it.each(['phone', 'identityNumber'] as const)(
      'rejects an OTP if the stored %s changes after sending',
      async (field) => {
        const response = await service.request(patient.identityNumber, actor);
        await db.getRepository(Patient).update(patient.id, {
          [field]: field === 'phone' ? '0987654321' : 'changed-identity',
        });
        await expect(
          service.confirm(response.challengeId, latestOtp(send), actor),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(
          await new UserPatientAccessService(db).profileIds(actor.id),
        ).toEqual([]);
      },
    );
    it('invalidates earlier codes when sending a new challenge', async () => {
      const first = await service.request(patient.identityNumber, actor);
      const firstOtp = latestOtp(send);
      const second = await service.request(patient.identityNumber, actor);
      await expect(
        service.confirm(first.challengeId, firstOtp, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.confirm(second.challengeId, latestOtp(send), actor),
      ).resolves.toMatchObject({ patientId: patient.id });
    });
    it('limits Zalo ZNS requests per account even when identity numbers are changed', async () => {
      for (let i = 0; i < 5; i++) await service.request(`unknown-${i}`, actor);
      await expect(
        service.request(patient.identityNumber, actor),
      ).rejects.toMatchObject({ status: 429 });
      expect(send).not.toHaveBeenCalled();
    });
    it('never creates a second owned profile for one account', async () => {
      await db.getRepository(Patient).save({
        fullName: 'Already owned',
        patientAccountId: actor.id,
        ownershipVerifiedAt: new Date(),
      });
      const response = await service.request(patient.identityNumber, actor);
      expect(send).not.toHaveBeenCalled();
      await expect(
        service.confirm(response.challengeId, '123456', actor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    it('serializes competing claims so only one patient account can own a profile', async () => {
      const other = await anotherActor();
      const first = await service.request(patient.identityNumber, actor);
      const firstOtp = latestOtp(send);
      const second = await service.request(patient.identityNumber, other);
      const secondOtp = latestOtp(send);
      const outcomes = await Promise.allSettled([
        service.confirm(first.challengeId, firstOtp, actor),
        service.confirm(second.challengeId, secondOtp, other),
      ]);
      expect(
        outcomes.filter((value) => value.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        await db.getRepository(PatientProfileAccess).countBy({
          patientId: patient.id,
          relationship: PatientRelationship.SELF,
        }),
      ).toBe(1);
    });
    it('rejects ambiguous identity matches instead of choosing a record', async () => {
      await db.getRepository(Patient).save({
        fullName: 'Duplicate legacy identity',
        identityNumber: ` ${patient.identityNumber} `,
        phone: patient.phone,
      });
      await service.request(patient.identityNumber, actor);
      expect(send).not.toHaveBeenCalled();
    });
    it('verifies the OTP delivered through the actual ZNS request contract', async () => {
      send.mockRestore();
      const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ error: 0, data: { msg_id: 'test-message-id' } }),
      } as Response);
      const response = await service.request(patient.identityNumber, actor);
      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body.phone).toBe('84901234567');
      expect(body.template_id).toBe('123456');
      const grant = await service.confirm(
        response.challengeId,
        body.template_data.otp,
        actor,
      );
      expect(grant.patientId).toBe(patient.id);
      expect(grant.status).toBe(AccessStatus.ACTIVE);
    });
    it('invalidates a challenge when Zalo rejects a message with HTTP 200', async () => {
      send.mockRestore();
      jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ error: -124, message: 'Invalid OA token' }),
      } as Response);
      const response = await service.request(patient.identityNumber, actor);
      const challenge = await db
        .getRepository(PatientIdentityChallenge)
        .findOneByOrFail({ id: response.challengeId });
      expect(challenge.usedAt).toBeInstanceOf(Date);
      expect(challenge.verifiedAt).toBeNull();
      expect(
        await new UserPatientAccessService(db).profileIds(actor.id),
      ).toEqual([]);
    });
    it('does not expose a matched profile when Zalo ZNS delivery fails', async () => {
      send.mockRejectedValue(new Error('provider-private-data'));
      const result = await service.request(patient.identityNumber, actor);
      expect(result.message).toContain('Nếu thông tin đủ điều kiện');
      const challenge = await db
        .getRepository(PatientIdentityChallenge)
        .findOneByOrFail({ id: result.challengeId });
      expect(challenge.usedAt).toBeInstanceOf(Date);
      expect(challenge.verifiedAt).toBeNull();
    });
    it('fails uniformly when no Zalo ZNS provider is configured', async () => {
      delete process.env.ZALO_ZNS_ACCESS_TOKEN;
      await expect(
        service.request('000000000000', actor),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        service.request(patient.identityNumber, actor),
      ).rejects.toMatchObject({ status: 503 });
      expect(send).not.toHaveBeenCalled();
    });
  },
);
