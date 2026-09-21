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
import { LoggerService } from 'src/core/logger/logger.service';
import { User } from '../users/entities/user.entity';
import { IUser } from '../users/interfaces/user.interface';
import { UsersService } from '../users/users.service';
import { RefreshTokenResponseDto } from './dto/jwt.dto';
import { LoginResponseDto } from './dto/login.dto';
@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly loggerService: LoggerService,
  ) {}

  async login(email: string, password: string, { ipAddress, deviceInfo, userAgent }): Promise<LoginResponseDto> {
    try {
      if (await this.redisService.get(`lock_account:${email}`)) {
        throw new ForbiddenException(
          `${Error.TOO_MANY_REQUESTS} ` + (await this.redisService.getTTL(`lock_account:${email}`)) + ' giây nữa',
        );
      }
      this.loggerService.log('Đăng nhập', 'AuthService', {
        email,
        ipAddress,
        userAgent: userAgent?.substring(0, 100),
        deviceInfo,
      });
      const user = await this.usersService.findByEmail(email);
      if (!user) {
        this.loggerService.logAuthError('Email hoặc mật khẩu không hợp lệ', 'login', {
          email,
          ipAddress,
        });
        throw new NotFoundException(Error.EMAIL_OR_PASSWORD_ERROR);
      }
      const passwordValid = await this.comparePasswords(password, user.password);
      if (!passwordValid) {
        await this.handleFailedLoginAttempt(email, user.id, ipAddress);
        throw new UnauthorizedException(Error.EMAIL_OR_PASSWORD_ERROR);
      }
      if (!user.isActive) {
        this.loggerService.logAuthError('User không hoạt động', 'login', {
          email,
          ipAddress,
          userId: user.id,
        });
        throw new ForbiddenException(Error.FORBIDDEN);
      }
      const sessionID = this.generateSessionID();
      const [token, refreshToken] = await Promise.all([
        this.handleGenerateToken(user, sessionID),
        this.handleGenerateRefreshToken(user, sessionID),
      ]);
      const cacheTTL = 7 * 24 * 60 * 60;
      await Promise.all([
        this.redisService.set(`user_session:${user.id}`, sessionID, cacheTTL),
        this.redisService.set(`user_active:${user.id}`, user.isActive.toString()),
        this.redisService.set(`refresh_token:${user.id}`, refreshToken.refresh_token, cacheTTL),
        this.redisService.del(`failed_login_attempts:${email}`),
      ]);
      this.loggerService.logUserLogin(user.id, user.email, ipAddress, userAgent);
      return this.buildLoginResponse(user, token, refreshToken);
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof UnauthorizedException ||
        error instanceof ForbiddenException ||
        error instanceof HttpException
      ) {
        throw error;
      }
      this.loggerService.logAuthError('Lỗi đăng nhập', 'login', {
        email,
        ipAddress,
        error: error.message,
      });
      throw new InternalServerErrorException(Error.SOMETHING_WENT_WRONG);
    }
  }

  private generateSessionID(): string {
    const { v4: uuidv4 } = require('uuid');
    return uuidv4();
  }

  private async handleFailedLoginAttempt(email: string, userId: string, ipAddress: string): Promise<void> {
    const cacheKey = `failed_login_attempts:${email}`;
    const failedData = await this.getFailedLoginAttempts(cacheKey);

    failedData.attempts++;
    failedData.lastAttempt = new Date().toISOString();

    await this.redisService.set(cacheKey, JSON.stringify(failedData), Constants.FAILED_LOGIN_ATTEMPTS_TIMEOUT);

    this.loggerService.logAuthError('Email hoặc mật khẩu không hợp lệ', 'login', {
      email,
      ipAddress,
      userId,
    });

    if (failedData.attempts >= Constants.MAX_FAILED_LOGIN_ATTEMPTS) {
      await this.redisService.set(`lock_account:${email}`, 'true', Constants.FAILED_LOGIN_ATTEMPTS_TIMEOUT);
      throw new UnauthorizedException(Error.TOO_MANY_REQUESTS);
    }
  }

  private async getFailedLoginAttempts(cacheKey: string): Promise<{ attempts: number; lastAttempt: string }> {
    const cached = await this.redisService.get(cacheKey);
    if (!cached) {
      return { attempts: 0, lastAttempt: new Date().toISOString() };
    }
    try {
      return JSON.parse(cached);
    } catch {
      return { attempts: 0, lastAttempt: new Date().toISOString() };
    }
  }

  private buildLoginResponse(user: User, token: any, refreshToken: any): LoginResponseDto {
    return {
      accessToken: token.access_token,
      refreshToken: refreshToken.refresh_token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        department: (user as any).department ? { departmentCode: (user as any).department.departmentCode } : null,
        position: user.position ? { positionCode: user.position.positionCode } : null,
      },
    };
  }

  private async handleGenerateToken(user: IUser, sessionId: string) {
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
        position: user.position
          ? {
              positionCode: user.position.positionCode,
            }
          : null,
        level: user.position?.level,
      },
      { secret: process.env.JWT_SECRET, expiresIn: '30m' },
    );
    return { access_token: token };
  }

  private async handleGenerateRefreshToken(user: IUser, sessionId: string) {
    const refreshToken = this.jwtService.sign(
      { id: user.id, sessionId: sessionId },
      { secret: process.env.JWT_SECRET, expiresIn: '7d' },
    );
    return { refresh_token: refreshToken };
  }

  private async comparePasswords(plainPassword: string, hashedPassword: string): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: process.env.JWT_SECRET,
      });
      this.loggerService.log('Đăng xuất', 'AuthService', {
        userId: payload.id,
      });
      await Promise.all([
        this.redisService.set(`blacklist_token:${refreshToken}`, refreshToken, 7 * 24 * 60 * 60),
        this.redisService.del(`refresh_token:${payload.id}`),
        this.redisService.del(`user_session:${payload.id}`),
      ]);
      this.loggerService.logUserLogout(payload.id, payload.email);
    } catch (error) {
      throw new BadRequestException(Error.SOMETHING_WENT_WRONG);
    }
  }
  async refreshToken(refreshToken: string): Promise<RefreshTokenResponseDto> {
    try {
      this.loggerService.log('Token refresh attempt', 'AuthService');

      const payload = this.jwtService.verify(refreshToken, {
        secret: process.env.JWT_SECRET,
      });
      const isActive = await this.redisService.get(`user_active:${payload.id}`);
      if (isActive === 'false') {
        this.loggerService.logAuthError('Tài khoản không hoạt động', 'refreshToken', {
          userId: payload.id,
        });
        throw new ForbiddenException(Error.FORBIDDEN);
      }
      const storedRefreshToken = await this.redisService.get(`refresh_token:${payload.id}`);
      if (storedRefreshToken !== refreshToken) {
        this.loggerService.logSecurityEvent('Không hợp lệ token để refresh', payload.id, {
          reason: 'Token không khớp',
        });
        throw new UnauthorizedException(Error.INVALID_TOKEN);
      }
      const user = await this.usersService.findById(payload.id);
      if (!user) {
        this.loggerService.logAuthError('Không tìm thấy user cho token refresh', 'refreshToken', {
          userId: payload.id,
        });
        throw new NotFoundException(Error.USER_NOT_FOUND);
      }
      const isBlacklisted = await this.isRefreshTokenBlacklisted(refreshToken);
      if (isBlacklisted) {
        this.loggerService.logSecurityEvent('Token refresh bị blacklist', user.id, {
          email: user.email,
        });
        throw new UnauthorizedException(Error.INVALID_TOKEN);
      }
      const newToken = await this.handleGenerateToken(user, payload.sessionId);

      this.loggerService.logTokenRefresh(user.id);

      return {
        accessToken: newToken.access_token,
      };
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof UnauthorizedException) {
        throw error;
      }
      this.loggerService.logAuthError('Lỗi token refresh', 'refreshToken', {
        error: error.message,
      });
      throw new UnauthorizedException(Error.INVALID_TOKEN);
    }
  }
  private async isRefreshTokenBlacklisted(token: string): Promise<boolean> {
    const isBlacklisted = await this.redisService.exists(`blacklist_token:${token}`);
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
