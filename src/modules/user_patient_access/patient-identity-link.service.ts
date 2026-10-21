import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource, IsNull, Not } from 'typeorm';
import { RedisService } from '../../core/cache/redis-cache.service';
import { AccountActor, AccountType } from '../../core/identity/account-type';
import {
  AccessStatus,
  PatientAccessLevel,
  PatientRelationship,
} from '../../core/enums/commom.enum';
import { PatientAccount } from '../patient_accounts/entities/patient-account.entity';
import { Patient } from '../patients/entities/patient.entity';
import { PatientIdentityChallenge } from './entities/patient-identity-challenge.entity';
import { PatientProfileAccess } from './entities/user-patient-access.entity';
import { ZaloZnsDeliveryService } from './zalo-zns-delivery.service';

const TTL_SECONDS = 5 * 60;
const WINDOW_SECONDS = 15 * 60;
const ACCEPTED =
  'Nếu thông tin đủ điều kiện, OTP sẽ được gửi qua Zalo của số điện thoại đã lưu trong hồ sơ. Mã có hiệu lực 5 phút.';
const INVALID = 'Mã OTP không hợp lệ, đã hết hạn hoặc không thể liên kết hồ sơ';

@Injectable()
export class PatientIdentityLinkService {
  private readonly logger = new Logger(PatientIdentityLinkService.name);
  constructor(
    private readonly db: DataSource,
    private readonly redis: RedisService,
    private readonly zns: ZaloZnsDeliveryService,
  ) {}

  private assertPatient(actor: AccountActor) {
    if (actor.accountType !== AccountType.PATIENT)
      throw new ForbiddenException();
  }
  private async limit(key: string, maximum: number) {
    if (
      (await this.redis.incrementWithExpiry(
        `auth:patient:identity-link:${key}`,
        WINDOW_SECONDS,
      )) > maximum
    )
      throw new HttpException(
        'Đã vượt quá số lần thử. Vui lòng thử lại sau.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }
  private fingerprint(patient: Patient) {
    return this.zns.digest(
      `contact:${JSON.stringify([patient.identityNumber?.trim(), patient.phone?.trim()])}`,
    );
  }
  private otpDigest(id: string, accountId: string, otp: string) {
    return this.zns.digest(`otp:${id}:${accountId}:${otp}`);
  }
  async request(identityNumber: string, actor: AccountActor, ip?: string) {
    this.assertPatient(actor);
    this.zns.assertConfigured();
    identityNumber = identityNumber.trim();
    await this.limit(`request:account:${actor.id}`, 5);
    if (ip) await this.limit(`request:ip:${this.zns.digest(ip)}`, 20);
    await this.limit(`request:identity:${this.zns.digest(identityNumber)}`, 5);
    const id = randomUUID();
    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + TTL_SECONDS * 1000);
    const result = await this.db.transaction(async (manager) => {
      const account = await manager
        .getRepository(PatientAccount)
        .findOne({
          where: { id: actor.id, isActive: true },
          lock: { mode: 'pessimistic_write' },
        });
      if (!account) throw new ForbiddenException();
      const candidates = await manager
        .getRepository(Patient)
        .createQueryBuilder('patient')
        .select([
          'patient.id',
          'patient.identityNumber',
          'patient.phone',
          'patient.patientAccountId',
        ])
        .where('trim(patient.identityNumber) = :identityNumber', {
          identityNumber,
        })
        .andWhere('patient.isActive = true')
        .take(2)
        .getMany();
      const candidate = candidates.length === 1 ? candidates[0] : null;
      const alreadyOwned = await manager
        .getRepository(Patient)
        .existsBy({
          patientAccountId: actor.id,
          ...(candidate ? { id: Not(candidate.id) } : {}),
        });
      const patient =
        candidate &&
        candidate.phone?.trim() &&
        !alreadyOwned &&
        (!candidate.patientAccountId || candidate.patientAccountId === actor.id)
          ? candidate
          : null;
      if (patient)
        await this.limit(
          `request:phone:${this.zns.digest(patient.phone.trim())}`,
          5,
        );
      const challenges = manager.getRepository(PatientIdentityChallenge);
      await challenges.update(
        { patientAccountId: actor.id, usedAt: IsNull() },
        { usedAt: new Date() },
      );
      await challenges.insert({
        id,
        patientAccountId: actor.id,
        patientId: patient?.id ?? null,
        otpDigest: this.otpDigest(id, actor.id, otp),
        contactDigest: patient ? this.fingerprint(patient) : null,
        expiresAt,
        attempts: 0,
      });
      return { phone: patient?.phone.trim() };
    });
    if (result.phone) {
      try {
        await this.zns.send(result.phone, otp, expiresAt);
      } catch {
        await this.db
          .getRepository(PatientIdentityChallenge)
          .update(id, { usedAt: new Date() });
        this.logger.warn('Patient profile OTP delivery failed');
      }
    }
    return { challengeId: id, expiresAt, message: ACCEPTED };
  }

  async confirm(
    challengeId: string,
    otp: string,
    actor: AccountActor,
    ip?: string,
  ) {
    this.assertPatient(actor);
    this.zns.assertConfigured();
    await this.limit(`confirm:account:${actor.id}`, 25);
    if (ip) await this.limit(`confirm:ip:${this.zns.digest(ip)}`, 100);
    const result = await this.db.transaction(async (manager) => {
      const accounts = manager.getRepository(PatientAccount);
      if (
        !(await accounts.findOne({
          where: { id: actor.id, isActive: true },
          lock: { mode: 'pessimistic_write' },
        }))
      )
        throw new ForbiddenException();
      const challenges = manager.getRepository(PatientIdentityChallenge);
      const challenge = await challenges.findOne({
        where: { id: challengeId, patientAccountId: actor.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !challenge ||
        challenge.usedAt ||
        challenge.attempts >= 5 ||
        challenge.expiresAt.getTime() <= Date.now()
      )
        return null;
      const digest = Buffer.from(this.otpDigest(challenge.id, actor.id, otp));
      const stored = Buffer.from(challenge.otpDigest);
      const valid =
        digest.length === stored.length && timingSafeEqual(digest, stored);
      const attempts = challenge.attempts + 1;
      await challenges.update(challenge.id, {
        attempts,
        ...(attempts >= 5 || valid ? { usedAt: new Date() } : {}),
      });
      // Return failure rather than throw inside the transaction so failed attempts persist.
      if (!valid || !challenge.patientId) return null;
      const patients = manager.getRepository(Patient);
      const patient = await patients.findOne({
        where: { id: challenge.patientId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !patient ||
        this.fingerprint(patient) !== challenge.contactDigest ||
        (patient.patientAccountId && patient.patientAccountId !== actor.id) ||
        (await patients.existsBy({
          patientAccountId: actor.id,
          id: Not(patient.id),
        }))
      )
        return null;
      const verifiedAt = new Date();
      await patients.update(patient.id, {
        patientAccountId: actor.id,
        ownershipVerifiedAt: verifiedAt,
        updatedByPatientAccountId: actor.id,
      });
      const grants = manager.getRepository(PatientProfileAccess);
      const existing = await grants.findOneBy({
        patientAccountId: actor.id,
        patientId: patient.id,
      });
      const grant = await grants.save(
        grants.create({
          ...existing,
          patientAccountId: actor.id,
          patientId: patient.id,
          relationship: PatientRelationship.SELF,
          accessLevel: PatientAccessLevel.FULL_ACCESS,
          status: AccessStatus.ACTIVE,
          isActive: true,
          isLegalGuardian: false,
          verifiedAt,
          verifiedByStaffId: null,
          updatedByPatientAccountId: actor.id,
          ...(existing ? {} : { createdByPatientAccountId: actor.id }),
        }),
      );
      await challenges.update(challenge.id, { verifiedAt });
      return grant;
    });
    if (!result) throw new BadRequestException(INVALID);
    return result;
  }
}
