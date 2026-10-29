import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { DataSource } from 'typeorm';
import { RedisService } from '../cache/redis-cache.service';
import { User } from '../../modules/users/entities/user.entity';
import { PatientAccount } from '../../modules/patient_accounts/entities/patient-account.entity';
import { AccountActor, AccountType, STAFF_ROLES } from './account-type';
import { UserRole } from '../enums/commom.enum';

interface TokenClaims {
  authVersion: number;
  sub: string;
  id: string;
  accountType: AccountType;
  tokenUse: 'ACCESS' | 'REFRESH';
  sessionId: string;
}
interface StoredSession {
  sessionId: string;
  refreshDigest: string;
}
export const secretDigest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

@Injectable()
export class SessionService {
  private readonly ttl = 7 * 24 * 60 * 60;
  constructor(
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
    private readonly db: DataSource,
  ) {}

  key(type: AccountType, id: string): string {
    return `auth:${type.toLowerCase()}:${id}:session`;
  }

  async account(type: AccountType, id: string) {
    const account =
      type === AccountType.STAFF
        ? await this.db.getRepository(User).findOne({
            where: { id, isActive: true },
            relations: { position: true, permissions: true },
          })
        : await this.db
            .getRepository(PatientAccount)
            .findOneBy({ id, isActive: true });
    if (
      !account ||
      (type === AccountType.STAFF &&
        !STAFF_ROLES.some((role) => role === (account as User).role))
    ) {
      throw new UnauthorizedException(
        'Tài khoản không hoạt động hoặc không hợp lệ',
      );
    }
    account.avatar = `${process.env.CLOUDINARY_URL}/${process.env.CLOUDINARY_NAME}/${account.avatar}`;
    return account;
  }

  publicAccount(account: User | PatientAccount, accountType: AccountType) {
    const staff =
      accountType === AccountType.STAFF ? (account as User) : undefined;
    return {
      id: account.id,
      email: account.email ?? '',
      ...(accountType === AccountType.PATIENT
        ? { phone: (account as PatientAccount).phone ?? '' }
        : {}),
      fullName: account.fullName,
      avatar: account.avatar,
      accountType,
      role: accountType === AccountType.STAFF ? staff!.role : UserRole.USER,
      // The client needs these grants only to decide which navigation to show.
      // Authorization remains enforced by the API for every request.
      ...(staff
        ? {
            permissions: (staff.permissions || [])
              .filter((permission) => permission.isActive)
              .map(({ id, permissionCode, action, resource }) => ({
                id,
                permissionCode,
                action,
                resource,
              })),
          }
        : {}),
    };
  }

  private claims(
    account: User | PatientAccount,
    accountType: AccountType,
    sessionId: string,
  ) {
    const staff =
      accountType === AccountType.STAFF ? (account as User) : undefined;
    return {
      ...this.publicAccount(account, accountType),
      authVersion: account.authVersion,
      sub: account.id,
      sessionId,
      position: staff?.position
        ? { positionCode: staff.position.positionCode }
        : null,
    };
  }

  async issue(type: AccountType, id: string, expectedVersion?: number) {
    const account = await this.account(type, id);
    if (
      expectedVersion !== undefined &&
      account.authVersion !== expectedVersion
    )
      throw new UnauthorizedException('Thông tin xác thực đã thay đổi');
    const sessionId = randomUUID();
    const claims = this.claims(account, type, sessionId);
    const accessToken = await this.jwt.signAsync(
      { ...claims, tokenUse: 'ACCESS', jti: randomUUID() },
      {
        secret: process.env.JWT_SECRET,
        issuer: 'clinic-auth',
        expiresIn: '30m',
      },
    );
    const refreshToken = await this.jwt.signAsync(
      {
        sub: id,
        id,
        accountType: type,
        sessionId,
        authVersion: account.authVersion,
        tokenUse: 'REFRESH',
        jti: randomUUID(),
      },
      {
        secret: process.env.JWT_SECRET,
        issuer: 'clinic-auth',
        expiresIn: '7d',
      },
    );
    await this.redis.setStrict(
      this.key(type, id),
      JSON.stringify({ sessionId, refreshDigest: secretDigest(refreshToken) }),
      this.ttl,
    );
    return {
      accessToken,
      refreshToken,
      user: this.publicAccount(account, type),
    };
  }

  private async verify(
    token: string,
    tokenUse: TokenClaims['tokenUse'],
  ): Promise<TokenClaims> {
    try {
      if (!token || typeof token !== 'string') throw new Error();
      const claims = await this.jwt.verifyAsync<TokenClaims>(token, {
        secret: process.env.JWT_SECRET,
        issuer: 'clinic-auth',
        algorithms: ['HS256'],
      });
      if (
        claims.tokenUse !== tokenUse ||
        !claims.sub ||
        claims.sub !== claims.id ||
        !claims.sessionId ||
        !Number.isSafeInteger(claims.authVersion)
      )
        throw new Error();
      return claims;
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
  }

  private async stored(claims: TokenClaims): Promise<StoredSession> {
    try {
      const raw = await this.redis.getStrict(
        this.key(claims.accountType, claims.sub),
      );
      const stored = raw ? (JSON.parse(raw) as StoredSession) : null;
      if (
        !stored ||
        stored.sessionId !== claims.sessionId ||
        typeof stored.refreshDigest !== 'string'
      )
        throw new Error();
      return stored;
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập đã bị thu hồi');
    }
  }

  async authenticate(token: string): Promise<AccountActor> {
    const claims = await this.verify(token, 'ACCESS');
    // if (allowedTypes && !allowedTypes.includes(claims.accountType))
    //   throw new UnauthorizedException(
    //     'Loại tài khoản không được phép truy cập',
    //   );
    await this.stored(claims);
    const account = await this.account(claims.accountType, claims.sub);
    if (claims.authVersion !== account.authVersion)
      throw new UnauthorizedException('Thông tin xác thực đã thay đổi');
    return {
      ...this.claims(account, claims.accountType, claims.sessionId),
      tokenUse: 'ACCESS',
    };
  }

  private async refreshClaims(token: string, type: AccountType) {
    const claims = await this.verify(token, 'REFRESH');
    const session = await this.stored(claims);
    const actual = Buffer.from(secretDigest(token));
    const expected = Buffer.from(session.refreshDigest);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw new UnauthorizedException('Refresh token không hợp lệ');
    const account = await this.account(type, claims.sub);
    if (claims.authVersion !== account.authVersion)
      throw new UnauthorizedException('Thông tin xác thực đã thay đổi');
    return claims;
  }

  async refresh(token: string, type: AccountType) {
    const claims = await this.refreshClaims(token, type);
    const account = await this.account(type, claims.sub);
    if (account.authVersion !== claims.authVersion)
      throw new UnauthorizedException('Thông tin xác thực đã thay đổi');
    const accessToken = await this.jwt.signAsync(
      {
        ...this.claims(account, type, claims.sessionId),
        tokenUse: 'ACCESS',
        jti: randomUUID(),
      },
      {
        secret: process.env.JWT_SECRET,
        issuer: 'clinic-auth',
        expiresIn: '30m',
      },
    );
    return { accessToken };
  }

  async logout(token: string, type: AccountType) {
    const claims = await this.refreshClaims(token, type);
    await this.redis.deleteSessionIfMatches(
      this.key(type, claims.sub),
      claims.sessionId,
    );
  }
  async revoke(type: AccountType, id: string) {
    await this.redis.delStrict(this.key(type, id));
  }
}
