import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource, Not } from 'typeorm';
import { RedisService } from '../../core/cache/redis-cache.service';
import { AccountActor, AccountType } from '../../core/identity/account-type';
import {
  AccessStatus,
  PatientAccessLevel,
  PatientRelationship,
} from '../../core/enums/commom.enum';
import { PatientAccount } from '../patient_accounts/entities/patient-account.entity';
import { Patient } from '../patients/entities/patient.entity';
import { PatientProfileAccess } from './entities/user-patient-access.entity';
import { SpeedSmsDeliveryService } from './speedsms-delivery.service';

const TTL_SECONDS = 5 * 60;
const WINDOW_SECONDS = 15 * 60;
const ACCEPTED =
  'Nếu thông tin đủ điều kiện, OTP sẽ được gửi qua Zalo của số điện thoại đã lưu trong hồ sơ. Mã có hiệu lực 5 phút.';
const INVALID = 'Mã OTP không hợp lệ, đã hết hạn hoặc không thể liên kết hồ sơ';

interface IdentityChallenge {
  id: string;
  patientAccountId: string;
  patientId: string | null;
  otpDigest: string;
  contactDigest: string | null;
  attempts: number;
}

@Injectable()
export class PatientIdentityLinkService {
  private readonly logger = new Logger(PatientIdentityLinkService.name);

  constructor(
    private readonly db: DataSource,
    private readonly redis: RedisService,
    private readonly sms: SpeedSmsDeliveryService,
  ) {}

  private assertPatient(actor: AccountActor) {
    if (actor.accountType !== AccountType.PATIENT)
      throw new ForbiddenException();
  }

  private async limit(key: string, maximum: number) {
    const redisKey = `auth:patient:identity-link:${key}`;
    if (
      (await this.redis.incrementWithExpiry(
        redisKey,
        WINDOW_SECONDS,
      )) > maximum
    ) {
      const retryAfter = Math.max(1, await this.redis.getTTL(redisKey));
      throw new HttpException(
        {
          message: `Đã vượt quá số lần thử. Vui lòng thử lại sau ${retryAfter} giây.`,
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private fingerprint(patient: Patient) {
    return this.sms.digest(
      `contact:${JSON.stringify([patient.identityNumber?.trim(), patient.phone?.trim()])}`,
    );
  }

  private otpDigest(id: string, accountId: string, otp: string) {
    return this.sms.digest(`otp:${id}:${accountId}:${otp}`);
  }

  private challengeKey(id: string) {
    return `auth:patient:identity-link:challenge:${id}`;
  }

  private async readChallenge(id: string): Promise<{
    raw: string;
    challenge: IdentityChallenge;
  } | null> {
    const raw = await this.redis.getStrict(this.challengeKey(id));
    if (!raw) return null;
    try {
      const challenge = JSON.parse(raw) as IdentityChallenge;
      if (
        challenge.id !== id ||
        typeof challenge.patientAccountId !== 'string' ||
        typeof challenge.otpDigest !== 'string' ||
        typeof challenge.attempts !== 'number'
      )
        return null;
      return { raw, challenge };
    } catch {
      return null;
    }
  }

  async request(identityNumber: string, actor: AccountActor, ip?: string) {
    this.assertPatient(actor);
    this.sms.assertConfigured();
    identityNumber = identityNumber.trim();
    await this.limit(`request:account:${actor.id}`, 5);
    if (ip) await this.limit(`request:ip:${this.sms.digest(ip)}`, 20);
    await this.limit(`request:identity:${this.sms.digest(identityNumber)}`, 5);

    const id = randomUUID();
    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + TTL_SECONDS * 1000);
    const result = await this.db.transaction(async (manager) => {
      const account = await manager.getRepository(PatientAccount).findOne({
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
      const alreadyOwned = await manager.getRepository(Patient).existsBy({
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
          `request:phone:${this.sms.digest(patient.phone.trim())}`,
          5,
        );

      return {
        id,
        patientAccountId: actor.id,
        patientId: patient?.id ?? null,
        otpDigest: this.otpDigest(id, actor.id, otp),
        contactDigest: patient ? this.fingerprint(patient) : null,
        attempts: 0,
        phone: patient?.phone.trim(),
      };
    });

    const { phone, ...challenge } = result;
    // This ephemeral state, including the OTP digest, is never written to PostgreSQL.
    await this.redis.setStrict(
      this.challengeKey(id),
      JSON.stringify(challenge),
      TTL_SECONDS,
    );
    if (phone) {
      try {
        await this.sms.send(phone, otp, expiresAt);
      } catch {
        await this.redis.delStrict(this.challengeKey(id));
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
    this.sms.assertConfigured();
    await this.limit(`confirm:account:${actor.id}`, 25);
    if (ip) await this.limit(`confirm:ip:${this.sms.digest(ip)}`, 100);

    let challenge: IdentityChallenge | null = null;
    for (let retry = 0; retry < 3; retry++) {
      const stored = await this.readChallenge(challengeId);
      if (
        !stored ||
        stored.challenge.patientAccountId !== actor.id ||
        stored.challenge.attempts >= 5
      )
        break;

      const digest = Buffer.from(this.otpDigest(challengeId, actor.id, otp));
      const savedDigest = Buffer.from(stored.challenge.otpDigest);
      const valid =
        digest.length === savedDigest.length &&
        timingSafeEqual(digest, savedDigest);
      const attempts = stored.challenge.attempts + 1;
      const replacement =
        valid || attempts >= 5
          ? null
          : JSON.stringify({ ...stored.challenge, attempts });

      if (
        await this.redis.compareAndSetStrict(
          this.challengeKey(challengeId),
          stored.raw,
          replacement,
        )
      ) {
        if (valid) challenge = stored.challenge;
        break;
      }
    }
    if (!challenge || !challenge.patientId)
      throw new BadRequestException(INVALID);
    const patientId = challenge.patientId;

    const result = await this.db.transaction(async (manager) => {
      const accounts = manager.getRepository(PatientAccount);
      if (
        !(await accounts.findOne({
          where: { id: actor.id, isActive: true },
          lock: { mode: 'pessimistic_write' },
        }))
      )
        throw new ForbiddenException();

      const patients = manager.getRepository(Patient);
      const patient = await patients.findOne({
        where: { id: patientId, isActive: true },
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
      return grants.save(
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
    });
    if (!result) throw new BadRequestException(INVALID);
    return result;
  }
}
