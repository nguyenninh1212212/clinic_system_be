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
import type {
  IUser,
  IUserPermission,
} from '../users/interfaces/user.interface';

export interface CurrentUserPermission {
  id: number;
  permissionCode: string;
  action: IUserPermission['action'];
  resource: IUserPermission['resource'];
}

export interface CurrentUserResponse extends Omit<IUser, 'permissions'> {
  accountType: AccountType;
  permissions: CurrentUserPermission[];
}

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
    ) {
      throw new UnauthorizedException('Thông tin đăng nhập không hợp lệ');
    }
    if (!user.isActive || !STAFF_ROLES.some((role) => role === user.role))
      throw new ForbiddenException(
        'Tài khoản không được phép đăng nhập nội bộ',
      );
    await this.redis.delStrict(key);
    return this.sessions.issue(AccountType.STAFF, user.id, user.authVersion);
  }

  refreshToken(token: string) {
    return this.sessions.refresh(token, AccountType.STAFF);
  }
  logout(token: string) {
    return this.sessions.logout(token, AccountType.STAFF);
  }
  async getCurrentUser(id: string): Promise<CurrentUserResponse> {
    const user = await this.users.findById(id);
    if (!user)
      throw new UnauthorizedException('Không tìm thấy tài khoản nhân sự');
    const permissions: CurrentUserPermission[] = [];
    const userPermissions: IUserPermission[] = user.permissions ?? [];
    for (const permission of userPermissions) {
      if (!permission.isActive) continue;
      permissions.push({
        id: permission.id,
        permissionCode: permission.permissionCode,
        action: permission.action,
        resource: permission.resource,
      });
    }

    return {
      ...user,
      accountType: AccountType.STAFF,
      permissions,
    };
  }
}
