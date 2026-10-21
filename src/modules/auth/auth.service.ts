import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { AccountType, STAFF_ROLES } from 'src/core/identity/account-type';
import { PasswordService } from 'src/core/identity/password.service';
import {
  SessionService,
  secretDigest,
} from 'src/core/identity/session.service';
import { UsersService } from '../users/users.service';
import { MedicalRegisterDto } from './dto/medical-register.dto';

/** Internal accounts only. OAuth and patient registration do not use this service. */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly redis: RedisService,
  ) {}

  async login(identifier: string, password: string) {
    const value =
      typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    const key = `auth:staff:login:${secretDigest(value)}`;
    if ((await this.redis.incrementWithExpiry(key, 900)) > 10)
      throw new ForbiddenException('Vui lòng thử lại sau 15 phút');
    const user = value.includes('@')
      ? await this.users.findByEmail(value)
      : await this.users.findByUsername(value);
    if (
      !user?.password ||
      typeof password !== 'string' ||
      !(await this.passwords.compare(password, user.password))
    )
      throw new UnauthorizedException('Thông tin đăng nhập không hợp lệ');
    if (!user.isActive || !STAFF_ROLES.some((role) => role === user.role))
      throw new ForbiddenException(
        'Tài khoản không được phép đăng nhập nội bộ',
      );
    await this.redis.delStrict(key);
    return this.sessions.issue(AccountType.STAFF, user.id, user.authVersion);
  }
  async registerMedical(dto: MedicalRegisterDto) {
    const user = await this.users.registerMedical(dto);
    return this.sessions.publicAccount(user, AccountType.STAFF);
  }
  refreshToken(token: string) {
    return this.sessions.refresh(token, AccountType.STAFF);
  }
  logout(token: string) {
    return this.sessions.logout(token, AccountType.STAFF);
  }
  async getCurrentUser(id: string) {
    const user = await this.users.findById(id);
    if (!user) throw new UnauthorizedException('Không tìm thấy tài khoản nhân sự');
    return { ...user, accountType: AccountType.STAFF };
  }
}
