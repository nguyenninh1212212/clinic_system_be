import { BadRequestException, Injectable } from '@nestjs/common';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { RedisService } from '../../core/cache/redis-cache.service';
import { SpeedSmsDeliveryService } from '../user_patient_access/speedsms-delivery.service';
import { SocialProfile } from '../auth/social-auth.service';
import { PatientAccountsService } from './patient-accounts.service';
import { patientPhone } from './patient-phone';

interface PendingRegistration {
  profile: SocialProfile;
  phone?: string;
  digest?: string;
  attempts: number;
  expiresAt?: number;
}
@Injectable()
export class SocialPhoneRegistrationService {
  constructor(
    private readonly redis: RedisService,
    private readonly sms: SpeedSmsDeliveryService,
    private readonly accounts: PatientAccountsService,
  ) {}
  private key(intent: string) {
    return `auth:patient:social-registration:${intent}`;
  }
  private async limit(key: string, max: number, ttl = 900) {
    const redisKey = `auth:patient:social-registration:limit:${key}`;
    // if (
    //   (await this.redis.incrementWithExpiry(
    //     redisKey,
    //     ttl,
    //   )) > max
    // ) {
    //   const retryAfter = Math.max(1, await this.redis.getTTL(redisKey));
    //   throw new BadRequestException({
    //     message: `Đã vượt quá số lần thử. Vui lòng thử lại sau ${retryAfter} giây.`,
    //     retryAfter,
    //   });
    // }
  }
  private async read(intent: string) {
    const raw = await this.redis.getStrict(this.key(intent));
    if (!raw)
      throw new BadRequestException(
        'Phiên đăng ký đã hết hạn. Vui lòng đăng nhập Google/Facebook lại.',
      );
    return { raw, data: JSON.parse(raw) as PendingRegistration };
  }
  async begin(profile: SocialProfile) {
    if (!(await this.accounts.socialPhoneRequired(profile))) return null;
    const intent = randomBytes(32).toString('hex');
    // Store only the identity verified by the OAuth callback, never provider tokens.
    const { provider, providerId, email, emailVerified, fullName, avatar } =
      profile;
    await this.redis.setStrict(
      this.key(intent),
      JSON.stringify({
        profile: {
          provider,
          providerId,
          email,
          emailVerified,
          fullName,
          avatar,
        },
        attempts: 0,
      }),
      900,
    );
    return intent;
  }
  async request(intent: string, value: string, ip = '') {
    this.sms.assertConfigured();
    const phone = patientPhone(value);
    await this.limit(`ip:${this.sms.digest(ip)}`, 20);
    await this.limit(`phone:${this.sms.digest(phone)}`, 5);
    await this.limit(`cooldown:${intent}`, 1, 60);
    const { raw, data } = await this.read(intent);
    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = Date.now() + 300000;
    const updated = JSON.stringify({
      ...data,
      phone,
      digest: this.sms.digest(`social:${intent}:${phone}:${otp}`),
      attempts: 0,
      expiresAt,
    });
    if (!(await this.redis.compareAndSetStrict(this.key(intent), raw, updated)))
      throw new BadRequestException(
        'Phiên đăng ký đã thay đổi. Vui lòng thử lại.',
      );
    try {
      await this.sms.send(phone, otp, new Date(expiresAt));
    } catch (error) {
      await this.redis.compareAndSetStrict(
        this.key(intent),
        updated,
        JSON.stringify({ profile: data.profile, attempts: 0 }),
      );
      throw error;
    }
    return { message: 'Đã gửi OTP tới số điện thoại. Mã có hiệu lực 5 phút.' };
  }
  async complete(intent: string, otp: string, ip = '') {
    this.sms.assertConfigured();
    await this.limit(`confirm:ip:${this.sms.digest(ip)}`, 30);
    for (let retry = 0; retry < 3; retry++) {
      const { raw, data } = await this.read(intent);
      if (
        !data.phone ||
        !data.digest ||
        !data.expiresAt ||
        data.expiresAt <= Date.now() ||
        data.attempts >= 5
      )
        break;
      const supplied = Buffer.from(
        this.sms.digest(`social:${intent}:${data.phone}:${otp}`),
      );
      const saved = Buffer.from(data.digest);
      const valid =
        supplied.length === saved.length && timingSafeEqual(supplied, saved);
      const attempts = data.attempts + 1;
      if (
        await this.redis.compareAndSetStrict(
          this.key(intent),
          raw,
          valid || attempts >= 5 ? null : JSON.stringify({ ...data, attempts }),
        )
      ) {
        if (valid)
          return this.accounts.loginWithSocialProfile(data.profile, data.phone);
        break;
      }
    }
    throw new BadRequestException('OTP không hợp lệ hoặc đã hết hạn');
  }
}
