import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, FindOptionsSelect, In } from 'typeorm';
import { patientPhone, phoneVariants } from './patient-phone';
import { randomBytes } from 'node:crypto';
import { AuthProvider } from 'src/core/enums/commom.enum';
import { AccountType } from 'src/core/identity/account-type';
import { PasswordService } from 'src/core/identity/password.service';
import {
  SessionService,
  secretDigest,
} from 'src/core/identity/session.service';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { SocialProfile } from '../auth/social-auth.service';
import { PatientAccount } from './entities/patient-account.entity';
import { PatientAuthProvider } from './entities/patient-auth-provider.entity';
import { PatientPasswordReset } from './entities/patient-password-reset.entity';
import {
  RegisterPatientAccountDto,
  UpdatePatientAccountDto,
} from './dto/patient-account.dto';
import { PasswordResetDeliveryService } from './password-reset-delivery.service';

// Password is selected explicitly only for authentication operations, never for admin responses.
const AUTH_ACCOUNT_SELECT: FindOptionsSelect<PatientAccount> = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  avatar: true,
  password: true,
  isActive: true,
  authVersion: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class PatientAccountsService {
  constructor(
    private readonly db: DataSource,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly redis: RedisService,
    private readonly delivery: PasswordResetDeliveryService,
  ) {}
  private async throttle(
    action: string,
    value: string,
    limit: number,
    ttl = 900,
  ) {
    if (
      (await this.redis.incrementWithExpiry(
        `auth:patient:${action}:${secretDigest(value)}`,
        ttl,
      )) > limit
    )
      throw new ForbiddenException('Vui lòng thử lại sau');
  }
  private accountWithPassword(emailOrId: string, byId = false) {
    return this.db.getRepository(PatientAccount).findOne({
      where: byId
        ? { id: emailOrId }
        : [{ email: emailOrId }, { phone: emailOrId }],
      select: AUTH_ACCOUNT_SELECT,
    });
  }
  private async unique<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (
        (error as { driverError?: { code?: string } }).driverError?.code ===
        '23505'
      )
        throw new ConflictException(
          'Thông tin tài khoản hoặc phương thức đăng nhập đã tồn tại',
        );
      throw error;
    }
  }
  async register(dto: RegisterPatientAccountDto, ip = '') {
    const phone = patientPhone(dto.phone);
    const email = dto.email?.trim().toLowerCase() || null;
    const fullName = dto.fullName.trim();
    if (!phone || !fullName)
      throw new BadRequestException(
        'Họ tên và số điện thoại không được để trống',
      );
    await this.throttle('register', ip || phone, 10);
    const password = await this.passwords.hash(dto.password);
    const id = await this.unique(() =>
      this.db.transaction(async (manager) => {
        const accounts = manager.getRepository(PatientAccount);
        if (await accounts.existsBy({ phone: In(phoneVariants(phone)) }))
          throw new ConflictException('Số điện thoại đã được đăng ký');
        if (email && (await accounts.existsBy({ email })))
          throw new ConflictException('Email đã được đăng ký');
        const account = await accounts.save(
          accounts.create({
            email,
            password,
            fullName,
            phone,
            isActive: true,
          }),
        );
        return account.id;
      }),
    );
    // No clinical profile is created or claimed at registration.
    return this.sessions.issue(AccountType.PATIENT, id);
  }
  async login(identifier: string, password: string) {
    const email =
      typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    await this.throttle('login', email, 10);
    const account = await this.accountWithPassword(email);
    if (
      !account?.password ||
      typeof password !== 'string' ||
      !(await this.passwords.compare(password, account.password))
    )
      throw new UnauthorizedException(
        'Email, số điện thoại hoặc mật khẩu không hợp lệ',
      );
    if (!account.isActive)
      throw new ForbiddenException('Tài khoản không hoạt động');
    await this.redis.delStrict(`auth:patient:login:${secretDigest(email)}`);
    return this.sessions.issue(
      AccountType.PATIENT,
      account.id,
      account.authVersion,
    );
  }
  async me(id: string) {
    return this.sessions.publicAccount(
      await this.sessions.account(AccountType.PATIENT, id),
      AccountType.PATIENT,
    );
  }
  async update(id: string, dto: UpdatePatientAccountDto) {
    const fullName = dto.fullName?.trim();
    const phone = dto.phone === undefined ? undefined : patientPhone(dto.phone);
    const email = dto.email === null ? null : dto.email?.trim().toLowerCase();
    if (dto.fullName !== undefined && !fullName)
      throw new BadRequestException('Họ tên không được để trống');
    if (dto.phone !== undefined && !phone)
      throw new BadRequestException('Số điện thoại không được để trống');

    await this.unique(() =>
      this.db.transaction(async (manager) => {
        const accounts = manager.getRepository(PatientAccount);
        const account = await accounts.findOneOrFail({
          where: { id, isActive: true },
          lock: { mode: 'pessimistic_write' },
        });
        if (phone && phone !== account.phone) {
          if (await accounts.existsBy({ phone: In(phoneVariants(phone)) }))
            throw new ConflictException('Số điện thoại đã được đăng ký');
        }
        if (email && email !== account.email) {
          if (await accounts.existsBy({ email }))
            throw new ConflictException('Email đã được đăng ký');
        }
        await accounts.update(id, {
          ...(fullName !== undefined ? { fullName } : {}),
          ...(phone !== undefined ? { phone } : {}),
          ...(email !== undefined ? { email } : {}),
        });
      }),
    );
    return this.me(id);
  }
  refresh(token: string) {
    return this.sessions.refresh(token, AccountType.PATIENT);
  }
  logout(token: string) {
    return this.sessions.logout(token, AccountType.PATIENT);
  }

  async socialPhoneRequired(profile: SocialProfile) {
    const provider = await this.db
      .getRepository(PatientAuthProvider)
      .findOneBy({
        provider: profile.provider,
        providerUserId: profile.providerId,
      });
    if (!provider) return true;
    const account = await this.db
      .getRepository(PatientAccount)
      .findOneBy({ id: provider.patientAccountId });
    if (!account?.isActive)
      throw new ForbiddenException('Tài khoản không hoạt động');
    return !account.phone?.trim();
  }

  async loginWithSocialProfile(profile: SocialProfile, verifiedPhone?: string) {
    if (
      ![AuthProvider.GOOGLE, AuthProvider.FACEBOOK].includes(
        profile.provider,
      ) ||
      !profile.providerId
    )
      throw new UnauthorizedException('OAuth provider không hợp lệ');
    const id = await this.unique(() =>
      this.db.transaction(async (manager) => {
        const providers = manager.getRepository(PatientAuthProvider);
        const existing = await providers.findOneBy({
          provider: profile.provider,
          providerUserId: profile.providerId,
        });
        const phone = verifiedPhone ? patientPhone(verifiedPhone) : undefined;
        const accounts = manager.getRepository(PatientAccount);
        if (existing) {
          const account = await accounts.findOne({
            where: { id: existing.patientAccountId, isActive: true },
            lock: { mode: 'pessimistic_write' },
          });
          if (!account)
            throw new ForbiddenException('Tài khoản không hoạt động');
          if (!account.phone?.trim()) {
            if (!phone)
              throw new BadRequestException(
                'Cần bổ sung và xác minh số điện thoại trước khi đăng nhập',
              );
            if (await accounts.existsBy({ phone: In(phoneVariants(phone)) }))
              throw new ConflictException('Số điện thoại đã được đăng ký');
            await accounts.update(account.id, {
              phone,
              phoneVerifiedAt: new Date(),
            });
          }
          return account.id;
        }
        if (!phone)
          throw new BadRequestException(
            'Cần bổ sung và xác minh số điện thoại trước khi tạo tài khoản',
          );
        if (await accounts.existsBy({ phone: In(phoneVariants(phone)) }))
          throw new ConflictException('Số điện thoại đã được đăng ký');
        const email = profile.emailVerified
          ? profile.email?.trim().toLowerCase() || null
          : null;
        if (email && (await accounts.existsBy({ email })))
          throw new ConflictException(
            'Hãy đăng nhập bằng phương thức đã có rồi liên kết OAuth trong tài khoản',
          );
        const account = await accounts.save(
          accounts.create({
            email,
            phone,
            phoneVerifiedAt: new Date(),
            fullName: profile.fullName || 'Bệnh nhân',
            avatar: profile.avatar,
            isActive: true,
            emailVerifiedAt: profile.emailVerified && email ? new Date() : null,
          }),
        );
        await providers.save(
          providers.create({
            patientAccountId: account.id,
            provider: profile.provider,
            providerUserId: profile.providerId,
            providerEmail: email,
          }),
        );
        return account.id;
      }),
    );
    return this.sessions.issue(AccountType.PATIENT, id);
  }
  async linkProvider(id: string, profile: SocialProfile) {
    if (
      ![AuthProvider.GOOGLE, AuthProvider.FACEBOOK].includes(
        profile.provider,
      ) ||
      !profile.providerId
    )
      throw new BadRequestException('Provider không hợp lệ');
    return this.unique(() =>
      this.db.transaction(async (manager) => {
        const accounts = manager.getRepository(PatientAccount);
        const account = await accounts.findOneOrFail({
          where: { id, isActive: true },
          lock: { mode: 'pessimistic_write' },
        });
        const verifiedEmail = profile.emailVerified
          ? profile.email?.trim().toLowerCase()
          : undefined;
        if (!account.email && verifiedEmail) {
          if (await accounts.existsBy({ email: verifiedEmail }))
            throw new ConflictException(
              'Email đã thuộc tài khoản khác; không tự ghép tài khoản',
            );
          await accounts.update(id, {
            email: verifiedEmail,
            emailVerifiedAt: new Date(),
          });
        }
        const providers = manager.getRepository(PatientAuthProvider);
        if (
          await providers.existsBy({
            provider: profile.provider,
            providerUserId: profile.providerId,
          })
        )
          throw new ConflictException('Phương thức OAuth đã được liên kết');
        await providers.save(
          providers.create({
            patientAccountId: id,
            provider: profile.provider,
            providerUserId: profile.providerId,
            providerEmail: profile.email ?? null,
          }),
        );
        return { message: 'Đã liên kết phương thức đăng nhập' };
      }),
    );
  }
  async providers(id: string) {
    const links = await this.db.getRepository(PatientAuthProvider).find({
      where: { patientAccountId: id },
      select: { provider: true, createdAt: true },
    });
    const account = await this.accountWithPassword(id, true);
    return [
      ...(account?.password ? [AuthProvider.LOCAL] : []),
      ...links.map((link) => link.provider),
    ];
  }
  async unlinkProvider(id: string, provider: AuthProvider) {
    await this.db.transaction(async (manager) => {
      const account = await manager
        .getRepository(PatientAccount)
        .findOneOrFail({
          where: { id },
          select: AUTH_ACCOUNT_SELECT,
          lock: { mode: 'pessimistic_write' },
        });
      const providers = manager.getRepository(PatientAuthProvider);
      const links = await providers.findBy({ patientAccountId: id });
      if (!account.password && links.length <= 1)
        throw new BadRequestException(
          'Không thể gỡ phương thức đăng nhập duy nhất',
        );
      await providers.delete({ patientAccountId: id, provider });
    });
    return { message: 'Đã gỡ liên kết' };
  }
  async changePassword(
    id: string,
    password: string,
    oldPassword?: string,
    setOnly = false,
  ) {
    const hashed = await this.passwords.hash(password);
    await this.db.transaction(async (manager) => {
      const account = await manager
        .getRepository(PatientAccount)
        .findOneOrFail({
          where: { id },
          select: AUTH_ACCOUNT_SELECT,
          lock: { mode: 'pessimistic_write' },
        });
      if (
        account.password &&
        (setOnly ||
          !oldPassword ||
          !(await this.passwords.compare(oldPassword, account.password)))
      )
        throw new BadRequestException(
          'Mật khẩu hiện tại không đúng hoặc đã được thiết lập',
        );
      if (!setOnly && !account.password)
        throw new BadRequestException(
          'Dùng chức năng thiết lập mật khẩu cho tài khoản OAuth',
        );
      if (setOnly && !account.emailVerifiedAt)
        throw new BadRequestException(
          'Cần xác minh email bằng liên kết khôi phục trước khi thiết lập mật khẩu',
        );
      await manager.getRepository(PatientAccount).update(id, {
        password: hashed,
        authVersion: account.authVersion + 1,
      });
      await manager
        .getRepository(PatientPasswordReset)
        .update({ patientAccountId: id }, { usedAt: new Date() });
    });
    await this.sessions.revoke(AccountType.PATIENT, id);
    return { message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' };
  }
  async forgotPassword(emailValue: string, ip = '') {
    this.delivery.assertConfigured();
    const email = emailValue.trim().toLowerCase();
    await this.throttle('reset', `${ip}:${email}`, 3);
    const account = await this.db
      .getRepository(PatientAccount)
      .findOneBy({ email, isActive: true });
    if (account) {
      const token = randomBytes(32).toString('hex');
      const reset = await this.db.getRepository(PatientPasswordReset).save({
        patientAccountId: account.id,
        tokenDigest: secretDigest(token),
        expiresAt: new Date(Date.now() + 15 * 60_000),
      });
      try {
        await this.delivery.send(email, token);
      } catch (error) {
        await this.db
          .getRepository(PatientPasswordReset)
          .update(reset.id, { usedAt: new Date() });
        throw error;
      }
    }
    return {
      message:
        'Nếu tài khoản tồn tại, hướng dẫn khôi phục sẽ được gửi qua email.',
    };
  }
  async resetPassword(token: string, password: string, ip = '') {
    await this.throttle('reset-consume', ip, 20);
    const hashed = await this.passwords.hash(password);
    const id = await this.db.transaction(async (manager) => {
      const resets = manager.getRepository(PatientPasswordReset);
      const candidate = await resets.findOneBy({
        tokenDigest: secretDigest(token),
      });
      if (!candidate)
        throw new BadRequestException(
          'Liên kết khôi phục không hợp lệ hoặc đã hết hạn',
        );
      const accounts = manager.getRepository(PatientAccount);
      const account = await accounts.findOne({
        where: { id: candidate.patientAccountId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      const reset = await resets.findOne({
        where: { id: candidate.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!reset || reset.usedAt || reset.expiresAt.getTime() <= Date.now())
        throw new BadRequestException(
          'Liên kết khôi phục không hợp lệ hoặc đã hết hạn',
        );
      if (!account) throw new BadRequestException('Tài khoản không hợp lệ');
      await accounts.update(account.id, {
        password: hashed,
        emailVerifiedAt: new Date(),
        authVersion: account.authVersion + 1,
      });
      await resets.update(
        { patientAccountId: account.id },
        { usedAt: new Date() },
      );
      return account.id;
    });
    await this.sessions.revoke(AccountType.PATIENT, id);
    return { message: 'Đã khôi phục mật khẩu. Vui lòng đăng nhập lại.' };
  }
}
