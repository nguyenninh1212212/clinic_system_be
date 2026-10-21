import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Constants, Error } from 'src/constants/common.constants';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { AuthProvider, UserRole } from 'src/core/enums/commom.enum';
import { LoggerService } from 'src/core/logger/logger.service';
import { randomUUID } from 'node:crypto';
import { User } from '../users/entities/user.entity';
import { IUser } from '../users/interfaces/user.interface';
import { UsersService } from '../users/users.service';
import { RefreshTokenResponseDto } from './dto/jwt.dto';
import { LoginResponseDto } from './dto/login.dto';
import { RegisterDto } from './dto/social-login.dto';
import { MedicalRegisterDto } from './dto/medical-register.dto';
import type { AuthClientInfo } from './auth-client-info';

import { SocialAuthService, SocialProfile } from './social-auth.service';

export type AuthAudience = 'PATIENT' | 'MEDICAL';

interface JwtPayload {
  sub: string;
  id: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
  sessionId: string;
}
@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly loggerService: LoggerService,
    private readonly socialAuthService: SocialAuthService,
  ) {}

  async login(
    identifier: string,
    password: string,
    { ipAddress, deviceInfo, userAgent }: AuthClientInfo,
    audience: AuthAudience = 'PATIENT',
  ): Promise<LoginResponseDto> {
    const loginIdentifier =
      typeof identifier === 'string' ? identifier.trim() : '';
    let email = loginIdentifier;
    try {
      if (!loginIdentifier || typeof password !== 'string' || !password) {
        throw new BadRequestException(
          'Vui lòng nhập email hoặc số điện thoại và mật khẩu',
        );
      }
      const user = loginIdentifier.includes('@')
        ? await this.usersService.findByEmail(loginIdentifier)
        : await this.usersService.findByPhone(loginIdentifier);
      email = user?.email ?? loginIdentifier;
      if (await this.redisService.get(`lock_account:${email}`)) {
        throw new ForbiddenException(
          `${Error.TOO_MANY_REQUESTS} ` +
            (await this.redisService.getTTL(`lock_account:${email}`)) +
            ' giây nữa',
        );
      }
      this.loggerService.log('Đăng nhập', 'AuthService', {
        email,
        ipAddress,
        userAgent: (userAgent as string)?.substring(0, 100),
        deviceInfo,
      });
      if (!user) {
        this.loggerService.logAuthError(
          'Email, số điện thoại hoặc mật khẩu không hợp lệ',
          'login',
          {
            email,
            ipAddress,
          },
        );
        throw new NotFoundException(
          'Email, số điện thoại hoặc mật khẩu không hợp lệ',
        );
      }
      if (!user.password) {
        throw new BadRequestException(
          'Tài khoản này được đăng ký qua Google hoặc Facebook. Vui lòng đăng nhập bằng tài khoản mạng xã hội tương ứng hoặc thiết lập mật khẩu.',
        );
      }
      const passwordValid = await this.comparePasswords(
        password,
        user.password,
      );
      if (!passwordValid) {
        await this.handleFailedLoginAttempt(
          email,
          user.id,
          ipAddress as string,
        );
        throw new UnauthorizedException(
          'Email, số điện thoại hoặc mật khẩu không hợp lệ',
        );
      }
      if (!user.isActive) {
        this.loggerService.logAuthError('User không hoạt động', 'login', {
          email,
          ipAddress,
          userId: user.id,
        });
        throw new ForbiddenException(Error.FORBIDDEN);
      }

      return this.issueUserSession(user, ipAddress, userAgent, audience);
    } catch (error: any) {
      if (
        error instanceof NotFoundException ||
        error instanceof UnauthorizedException ||
        error instanceof ForbiddenException ||
        error instanceof BadRequestException ||
        error instanceof HttpException
      ) {
        throw error;
      }
      this.loggerService.logAuthError('Lỗi đăng nhập', 'login', {
        email,
        ipAddress,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        error: error.message,
      });
      throw new InternalServerErrorException(Error.SOMETHING_WENT_WRONG);
    }
  }

  /**
   * Register a new user with standard email/password
   */
  async register(
    registerDto: RegisterDto,
    {
      ipAddress,
      deviceInfo,
      userAgent,
    }: { ipAddress?: string; deviceInfo?: string; userAgent?: string },
  ): Promise<LoginResponseDto> {
    this.loggerService.log('Đăng ký tài khoản', 'AuthService', {
      email: registerDto.email,
      phone: registerDto.phone,
      ipAddress,
      deviceInfo,
    });

    const user = await this.usersService.register(registerDto);
    return this.issueUserSession(user, ipAddress, userAgent);
  }

  async registerMedical(dto: MedicalRegisterDto) {
    const user = await this.usersService.registerMedical(dto);
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };
  }

  async loginWithGoogle(
    token: string,
    {
      ipAddress,
      deviceInfo,
      userAgent,
    }: { ipAddress?: string; deviceInfo?: string; userAgent?: string },
  ): Promise<LoginResponseDto> {
    this.loggerService.log('Đăng nhập Google', 'AuthService', {
      ipAddress,
      deviceInfo,
    });

    const profile = await this.socialAuthService.verifyGoogleToken(token);
    const user = await this.usersService.findOrCreateSocialUser(profile);

    if (!user.isActive) {
      this.loggerService.logAuthError(
        'User không hoạt động',
        'loginWithGoogle',
        {
          userId: user.id,
          email: user.email,
        },
      );
      throw new ForbiddenException(Error.FORBIDDEN);
    }

    return this.issueUserSession(user, ipAddress, userAgent);
  }

  async loginWithFacebook(
    accessToken: string,
    {
      ipAddress,
      deviceInfo,
      userAgent,
    }: { ipAddress?: string; deviceInfo?: string; userAgent?: string },
  ): Promise<LoginResponseDto> {
    this.loggerService.log('Đăng nhập Facebook', 'AuthService', {
      ipAddress,
      deviceInfo,
    });

    const profile =
      await this.socialAuthService.verifyFacebookToken(accessToken);
    const user = await this.usersService.findOrCreateSocialUser(profile);

    if (!user.isActive) {
      this.loggerService.logAuthError(
        'User không hoạt động',
        'loginWithFacebook',
        {
          userId: user.id,
          email: user.email,
        },
      );
      throw new ForbiddenException(Error.FORBIDDEN);
    }

    return this.issueUserSession(user, ipAddress, userAgent);
  }

  /** Creates or links the local user after Passport verified the OAuth profile. */
  async loginWithSocialProfile(
    profile: SocialProfile,
    {
      ipAddress,
      deviceInfo,
      userAgent,
    }: { ipAddress?: string; deviceInfo?: string; userAgent?: string },
  ): Promise<LoginResponseDto> {
    this.loggerService.log(`Đăng nhập ${profile.provider}`, 'AuthService', {
      ipAddress,
      deviceInfo,
    });
    const user = await this.usersService.findOrCreateSocialUser(profile);
    if (!user.isActive) {
      this.loggerService.logAuthError(
        'User không hoạt động',
        'loginWithSocialProfile',
        { userId: user.id, email: user.email },
      );
      throw new ForbiddenException(Error.FORBIDDEN);
    }
    return this.issueUserSession(user, ipAddress, userAgent);
  }

  /**
   * Link an additional provider to current logged-in user
   */
  async linkProvider(
    userId: string,
    provider: AuthProvider,
    token: string,
  ): Promise<{ message: string }> {
    let profile: SocialProfile;

    if (provider === AuthProvider.GOOGLE) {
      profile = await this.socialAuthService.verifyGoogleToken(token);
    } else if (provider === AuthProvider.FACEBOOK) {
      profile = await this.socialAuthService.verifyFacebookToken(token);
    } else {
      throw new BadRequestException('Phương thức liên kết không được hỗ trợ');
    }

    await this.usersService.linkSocialProvider(userId, profile);
    this.loggerService.log(
      `Liên kết tài khoản ${provider} thành công`,
      'AuthService',
      { userId },
    );
    return { message: `Liên kết tài khoản ${provider} thành công` };
  }

  /**
   * Unlink a provider from current logged-in user
   */
  async unlinkProvider(
    userId: string,
    provider: AuthProvider,
  ): Promise<{ message: string }> {
    await this.usersService.unlinkSocialProvider(userId, provider);
    this.loggerService.log(
      `Hủy liên kết tài khoản ${provider} thành công`,
      'AuthService',
      { userId },
    );
    return { message: `Hủy liên kết tài khoản ${provider} thành công` };
  }

  /**
   * Get all linked login providers for current user
   */
  async getLinkedProviders(userId: string): Promise<string[]> {
    return this.usersService.getUserProviders(userId);
  }

  /**
   * Set password for a user who signed up via social login
   */
  async setPassword(
    userId: string,
    password: string,
  ): Promise<{ message: string }> {
    await this.usersService.setPasswordForSocialUser(userId, password);
    return { message: 'Thiết lập mật khẩu thành công' };
  }

  /**
   * Reusable helper to generate tokens, store session in Redis, and build response
   */
  private async issueUserSession(
    user: User,
    ipAddress?: string,
    userAgent?: string,
    audience: AuthAudience = 'PATIENT',
  ): Promise<LoginResponseDto> {
    const medicalRoles = [
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.MANAGER,
      UserRole.STAFF,
    ];
    const correctAudience =
      audience === 'PATIENT'
        ? user.role === UserRole.USER
        : medicalRoles.includes(user.role);
    if (!correctAudience) {
      throw new ForbiddenException('Tài khoản không thuộc nhóm đăng nhập này');
    }
    const sessionID = this.generateSessionID();
    const token = this.handleGenerateToken(user, sessionID);
    const refreshToken = this.handleGenerateRefreshToken(user, sessionID);

    const cacheTTL = 7 * 24 * 60 * 60;
    await Promise.all([
      this.redisService.set(`user_session:${user.id}`, sessionID, cacheTTL),
      this.redisService.set(`user_active:${user.id}`, user.isActive.toString()),
      this.redisService.set(
        `refresh_token:${user.id}`,
        refreshToken.refresh_token,
        cacheTTL,
      ),
      this.redisService.del(`failed_login_attempts:${user.email}`),
    ]);

    if (ipAddress) {
      this.loggerService.logUserLogin(
        user.id,
        user.email,
        ipAddress,
        userAgent ?? '',
      );
    }

    return this.buildLoginResponse(user, token, refreshToken);
  }

  private generateSessionID(): string {
    return randomUUID();
  }

  private async handleFailedLoginAttempt(
    email: string,
    userId: string,
    ipAddress: string,
  ): Promise<void> {
    const cacheKey = `failed_login_attempts:${email}`;
    const failedData = await this.getFailedLoginAttempts(cacheKey);

    failedData.attempts++;
    failedData.lastAttempt = new Date().toISOString();

    await this.redisService.set(
      cacheKey,
      JSON.stringify(failedData),
      Constants.FAILED_LOGIN_ATTEMPTS_TIMEOUT,
    );

    this.loggerService.logAuthError(
      'Email, số điện thoại hoặc mật khẩu không hợp lệ',
      'login',
      {
        email,
        ipAddress,
        userId,
      },
    );

    if (failedData.attempts >= Constants.MAX_FAILED_LOGIN_ATTEMPTS) {
      await this.redisService.set(
        `lock_account:${email}`,
        'true',
        Constants.FAILED_LOGIN_ATTEMPTS_TIMEOUT,
      );
      throw new UnauthorizedException(Error.TOO_MANY_REQUESTS);
    }
  }

  private async getFailedLoginAttempts(
    cacheKey: string,
  ): Promise<{ attempts: number; lastAttempt: string }> {
    const cached = await this.redisService.get(cacheKey);
    if (!cached) {
      return { attempts: 0, lastAttempt: new Date().toISOString() };
    }
    try {
      return JSON.parse(cached) as { attempts: number; lastAttempt: string };
    } catch {
      return { attempts: 0, lastAttempt: new Date().toISOString() };
    }
  }

  private buildLoginResponse(
    user: User,
    token: { access_token: string },
    refreshToken: { refresh_token: string },
  ): LoginResponseDto {
    return {
      accessToken: token.access_token,
      refreshToken: refreshToken.refresh_token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
      },
    };
  }

  private handleGenerateToken(user: IUser, sessionId: string) {
    const token = this.jwtService.sign(
      {
        id: user.id,
        role: user.role,
        sessionId,
        email: user.email,
        fullName: user.fullName,
        department: user.department
          ? {
              departmentCode: user.department.departmentCode,
            }
          : null,
        phone: user.phone,
      },
      { secret: process.env.JWT_SECRET, expiresIn: '30m' },
    );
    return { access_token: token };
  }

  private handleGenerateRefreshToken(user: IUser, sessionId: string) {
    const refreshToken = this.jwtService.sign(
      { id: user.id, sessionId: sessionId },
      { secret: process.env.JWT_SECRET, expiresIn: '7d' },
    );
    return { refresh_token: refreshToken };
  }

  private async comparePasswords(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const payload: JwtPayload = await this.jwtService.verifyAsync(
        refreshToken,
        {
          secret: process.env.JWT_SECRET,
        },
      );
      this.loggerService.log('Đăng xuất', 'AuthService', {
        userId: payload.id,
      });
      await Promise.all([
        this.redisService.set(
          `blacklist_token:${refreshToken}`,
          refreshToken,
          7 * 24 * 60 * 60,
        ),
        this.redisService.del(`refresh_token:${payload.id}`),
        this.redisService.del(`user_session:${payload.id}`),
      ]);
      this.loggerService.logUserLogout(payload.id, payload.email);
    } catch (err: any) {
      throw new BadRequestException(Error.SOMETHING_WENT_WRONG + err);
    }
  }
  async refreshToken(refreshToken: string): Promise<RefreshTokenResponseDto> {
    try {
      this.loggerService.log('Token refresh attempt', 'AuthService');

      const payload: JwtPayload = this.jwtService.verify(refreshToken, {
        secret: process.env.JWT_SECRET,
      });
      const isActive = await this.redisService.get(`user_active:${payload.id}`);
      if (isActive === 'false') {
        this.loggerService.logAuthError(
          'Tài khoản không hoạt động',
          'refreshToken',
          {
            userId: payload.id,
          },
        );
        throw new ForbiddenException(Error.FORBIDDEN);
      }
      const storedRefreshToken = await this.redisService.get(
        `refresh_token:${payload.id}`,
      );
      if (storedRefreshToken !== refreshToken) {
        this.loggerService.logSecurityEvent(
          'Không hợp lệ token để refresh',
          payload.id,
          {
            reason: 'Token không khớp',
          },
        );
        throw new UnauthorizedException(Error.INVALID_TOKEN);
      }
      const user = await this.usersService.findById(payload.id);
      if (!user) {
        this.loggerService.logAuthError(
          'Không tìm thấy user cho token refresh',
          'refreshToken',
          {
            userId: payload.id,
          },
        );
        throw new NotFoundException(Error.USER_NOT_FOUND);
      }
      const isBlacklisted = await this.isRefreshTokenBlacklisted(refreshToken);
      if (isBlacklisted) {
        this.loggerService.logSecurityEvent(
          'Token refresh bị blacklist',
          user.id,
          {
            email: user.email,
          },
        );
        throw new UnauthorizedException(Error.INVALID_TOKEN);
      }
      const newToken = this.handleGenerateToken(user, payload.sessionId);

      this.loggerService.logTokenRefresh(user.id);

      return {
        accessToken: newToken.access_token,
      };
    } catch (error: any) {
      if (
        error instanceof NotFoundException ||
        error instanceof UnauthorizedException
      ) {
        throw error;
      }
      const err = error as { message: string };
      this.loggerService.logAuthError('Lỗi token refresh', 'refreshToken', {
        error: err.message,
      });
      throw new UnauthorizedException(Error.INVALID_TOKEN);
    }
  }
  private async isRefreshTokenBlacklisted(token: string): Promise<boolean> {
    const isBlacklisted = await this.redisService.exists(
      `blacklist_token:${token}`,
    );
    return isBlacklisted;
  }
  async getCurrentUser(id: string): Promise<IUser> {
    const user = await this.usersService.findById(id);
    if (!user) {
      throw new NotFoundException(Error.USER_NOT_FOUND);
    }
    return user;
  }
}
