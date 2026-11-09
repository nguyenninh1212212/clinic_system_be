import { Injectable, Inject } from '@nestjs/common';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

@Injectable()
export class LoggerService {
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  log(message: string, context?: string, meta?: any) {
    this.logger.info(message, { context, ...meta });
  }

  error(message: string, stack?: string, context?: string, meta?: any) {
    this.logger.error(message, { context, stack, ...meta });
  }

  warn(message: string, context?: string, meta?: any) {
    this.logger.warn(message, { context, ...meta });
  }

  debug(message: string, context?: string, meta?: any) {
    this.logger.debug(message, { context, ...meta });
  }

  verbose(message: string, context?: string, meta?: any) {
    this.logger.verbose(message, { context, ...meta });
  }

  // Auth-specific logging methods
  logUserLogin(
    userId: string,
    email: string,
    ipAddress: string,
    userAgent: string,
  ) {
    this.log('User login successful', 'AuthService', {
      userId,
      email,
      ipAddress,
      userAgent,
      action: 'LOGIN',
    });
  }

  logUserRegistration(userId: string, email: string, role: string) {
    this.log('User registration successful', 'AuthService', {
      userId,
      email,
      role,
      action: 'REGISTRATION',
    });
  }

  logUserLogout(userId: string, email: string) {
    this.log('User logout successful', 'AuthService', {
      userId,
      email,
      action: 'LOGOUT',
    });
  }

  logTokenRefresh(userId: string) {
    this.log('Token refresh successful', 'AuthService', {
      userId,
      action: 'TOKEN_REFRESH',
    });
  }

  logPasswordChange(userId: string, email: string) {
    this.log('Password change successful', 'AuthService', {
      userId,
      email,
      action: 'PASSWORD_CHANGE',
    });
  }

  logAuthError(error: string, context: string, meta?: any) {
    this.error(`Authentication error: ${error}`, undefined, 'AuthService', {
      context,
      action: 'AUTH_ERROR',
      ...meta,
    });
  }

  logSecurityEvent(event: string, userId?: string, meta?: any) {
    this.warn(`Security event: ${event}`, 'SecurityService', {
      userId,
      action: 'SECURITY_EVENT',
      ...meta,
    });
  }
}
