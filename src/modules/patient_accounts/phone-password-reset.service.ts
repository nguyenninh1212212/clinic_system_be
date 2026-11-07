import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { RedisService } from '../../core/cache/redis-cache.service';
import { PasswordService } from '../../core/identity/password.service';
import { SessionService } from '../../core/identity/session.service';
import { AccountType } from '../../core/identity/account-type';
import { SpeedSmsDeliveryService } from '../user_patient_access/speedsms-delivery.service';
import { PatientAccount } from './entities/patient-account.entity';
import { PatientPasswordReset } from './entities/patient-password-reset.entity';

const TTL = 300;
const INVALID = 'OTP không hợp lệ, đã hết hạn hoặc đã được sử dụng';
interface Challenge {
  accountId: string | null;
  phone: string;
  authVersion: number;
  digest: string;
  attempts: number;
}

@Injectable()
export class PhonePasswordResetService {
  private readonly logger = new Logger(PhonePasswordResetService.name);
  constructor(
    private readonly db: DataSource,
    private readonly redis: RedisService,
    private readonly sms: SpeedSmsDeliveryService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
  ) {}

  private key(id: string) {
    return `auth:patient:phone-reset:challenge:${id}`;
  }
  private async limit(key: string, maximum: number, ttl = 900) {
    const redisKey = `auth:patient:phone-reset:${key}`;
    if (
      (await this.redis.incrementWithExpiry(
        redisKey,
        ttl,
      )) > maximum
    ) {
      const remaining = await this.redis.getTTL(redisKey);
      const retryAfter = Math.max(1, remaining);
      throw new BadRequestException({
        message: `Đã vượt quá số lần thử. Vui lòng thử lại sau ${retryAfter} giây.`,
        retryAfter,
      });
    }
  }
  private phone(value: string) {
    const compact = value.trim().replace(/[\s().-]/g, '');
    const local = compact.replace(/^(?:\+84|84)/, '0');
    if (!/^0[35789]\d{8}$/.test(local))
      throw new BadRequestException('Số điện thoại không hợp lệ');
    return local;
  }
  async request(value: string, ip = '') {
    this.sms.assertConfigured();
    const phone = this.phone(value);
    await this.limit(`request:ip:${this.sms.digest(ip)}`, 20);
    await this.limit(`request:phone:${this.sms.digest(phone)}`, 5);
    await this.limit(`cooldown:${this.sms.digest(phone)}`, 1, 60);
    const candidates = await this.db.getRepository(PatientAccount).find({
      where: {
        phone: In([phone, `84${phone.slice(1)}`, `+84${phone.slice(1)}`]),
        isActive: true,
      },
      take: 2,
    });
    // Ambiguous phone numbers must never select an arbitrary account.
    const account = candidates.length === 1 ? candidates[0] : null;
    const challengeId = randomUUID();
    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + TTL * 1000);
    const challenge: Challenge = {
      accountId: account?.id ?? null,
      phone: account?.phone ?? phone,
      authVersion: account?.authVersion ?? 0,
      digest: this.sms.digest(`password-reset:${challengeId}:${otp}`),
      attempts: 0,
    };
    await this.redis.setStrict(
      this.key(challengeId),
      JSON.stringify(challenge),
      TTL,
    );
    if (account) {
      try {
        await this.sms.send(phone, otp, expiresAt);
      } catch {
        await this.redis.delStrict(this.key(challengeId));
        this.logger.warn('Password recovery OTP delivery failed');
      }
    }
    return {
      challengeId,
      expiresAt,
      message:
        'Nếu số điện thoại đã đăng ký, mã OTP sẽ được gửi tới số điện thoại của bạn. Mã có hiệu lực 5 phút.',
    };
  }

  async reset(challengeId: string, otp: string, password: string, ip = '') {
    this.sms.assertConfigured();
    await this.limit(`confirm:ip:${this.sms.digest(ip)}`, 30);
    // Validate the password before consuming a valid OTP.
    const hashed = await this.passwords.hash(password);
    let accepted: Challenge | null = null;
    for (let retry = 0; retry < 3; retry++) {
      const raw = await this.redis.getStrict(this.key(challengeId));
      if (!raw) break;
      const challenge = JSON.parse(raw) as Challenge;
      if (challenge.attempts >= 5) break;
      const expected = Buffer.from(challenge.digest);
      const supplied = Buffer.from(
        this.sms.digest(`password-reset:${challengeId}:${otp}`),
      );
      const valid =
        expected.length === supplied.length &&
        timingSafeEqual(expected, supplied);
      const attempts = challenge.attempts + 1;
      if (
        await this.redis.compareAndSetStrict(
          this.key(challengeId),
          raw,
          valid || attempts >= 5
            ? null
            : JSON.stringify({ ...challenge, attempts }),
        )
      ) {
        if (valid) accepted = challenge;
        break;
      }
    }
    if (!accepted?.accountId) throw new BadRequestException(INVALID);
    const challenge = accepted;
    const id = accepted.accountId;
    await this.db.transaction(async (manager) => {
      const accounts = manager.getRepository(PatientAccount);
      const account = await accounts.findOne({
        where: { id, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !account ||
        account.phone !== challenge.phone ||
        account.authVersion !== challenge.authVersion
      )
        throw new BadRequestException(INVALID);
      await accounts.update(id, {
        password: hashed,
        authVersion: account.authVersion + 1,
        phoneVerifiedAt: new Date(),
      });
      await manager
        .getRepository(PatientPasswordReset)
        .update({ patientAccountId: id }, { usedAt: new Date() });
    });
    await this.sessions.revoke(AccountType.PATIENT, id);
    return { message: 'Đã khôi phục mật khẩu. Vui lòng đăng nhập lại.' };
  }
}
