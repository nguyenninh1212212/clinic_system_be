import { BadRequestException, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { RedisService } from '../../core/cache/redis-cache.service';
import { TwilioDeliveryService } from '../user_patient_access/twilio-delivery.service';
import { SocialProfile } from '../auth/social-auth.service';
import { PatientAccountsService } from './patient-accounts.service';
import { patientPhone } from './patient-phone';

interface PendingRegistration {
  profile: SocialProfile;
  phone?: string;
  verificationSid?: string;
  attempts: number;
  expiresAt?: number;
}
@Injectable()
export class SocialPhoneRegistrationService {
  constructor(
    private readonly redis: RedisService,
    private readonly sms: TwilioDeliveryService,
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
    const expiresAt = Date.now() + 300000;
    const updated = JSON.stringify({
      ...data,
      phone,
      verificationSid: '',
      attempts: 0,
      expiresAt,
    });
    if (!(await this.redis.compareAndSetStrict(this.key(intent), raw, updated)))
      throw new BadRequestException(
        'Phiên đăng ký đã thay đổi. Vui lòng thử lại.',
      );
    try {
      const verificationSid = await this.sms.send(phone, new Date(expiresAt));
      if (
        !(await this.redis.compareAndSetStrict(
          this.key(intent),
          updated,
          JSON.stringify({ ...JSON.parse(updated), verificationSid }),
        ))
      )
        throw new BadRequestException(
          'Registration session changed. Please retry.',
        );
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
        !data.verificationSid ||
        !data.expiresAt ||
        data.expiresAt <= Date.now() ||
        data.attempts >= 5
      )
        break;
      const valid = await this.sms.check(data.verificationSid, otp);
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
