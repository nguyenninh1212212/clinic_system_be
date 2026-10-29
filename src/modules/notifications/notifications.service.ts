import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { AccountActor, AccountType } from 'src/core/identity/account-type';
import { NotificationDto, NotificationQueryDto } from './dto/notification.dto';
import { StoredNotification } from './notification.types';

const NOTIFICATION_TTL_SECONDS = 30 * 24 * 60 * 60;

@Injectable()
export class NotificationsService {
  constructor(private readonly redis: RedisService) {}

  async createNotification(
    notification: NotificationDto,
  ): Promise<StoredNotification> {
    const { recipientId, recipientType, ...content } = notification;
    if (!Object.values(AccountType).includes(recipientType))
      throw new BadRequestException('Cáº§n loáº¡i ngÆ°á»i nháº­n');

    const createdAt = new Date();
    const saved: StoredNotification = {
      id: randomUUID(),
      ...content,
      isRead: false,
      userId: recipientType === AccountType.STAFF ? recipientId : null,
      patientAccountId:
        recipientType === AccountType.PATIENT ? recipientId : null,
      createdAt,
    };
    const indexKey = this.indexKey(recipientType, recipientId);
    await this.redis.setStrict(
      this.notificationKey(recipientType, recipientId, saved.id),
      JSON.stringify(saved),
      NOTIFICATION_TTL_SECONDS,
    );
    await this.redis.zAddStrict(indexKey, createdAt.getTime(), saved.id);
    await this.redis.expireStrict(indexKey, NOTIFICATION_TTL_SECONDS);
    return saved;
  }

  async getNotifications(
    actor: AccountActor,
    query: NotificationQueryDto = new NotificationQueryDto(),
  ): Promise<{
    notifications: StoredNotification[];
    unRead: number;
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const {
      page = 1,
      limit = 5,
      isRead,
      type,
      search,
      dateFrom,
      dateTo,
    } = query;
    const indexKey = this.indexKey(actor.accountType, actor.id);
    const ids = await this.redis.zRangeStrict(indexKey, 0, -1);
    const items = await Promise.all(
      ids.map(async (id) => {
        const raw = await this.redis.getStrict(
          this.notificationKey(actor.accountType, actor.id, id),
        );
        return raw ? (JSON.parse(raw) as StoredNotification) : null;
      }),
    );
    const expiredIds = ids.filter((_, index) => !items[index]);
    await this.redis.zRemStrict(indexKey, ...expiredIds);

    const expectedRead =
      isRead === undefined
        ? undefined
        : isRead === true || isRead === ('true' as any);
    const searchTerm = search?.toLocaleLowerCase();
    const start = dateFrom
      ? new Date(dateFrom).getTime()
      : Number.MIN_SAFE_INTEGER;
    const end = dateTo
      ? new Date(`${dateTo}T23:59:59.999`).getTime()
      : Number.MAX_SAFE_INTEGER;
    const filtered = items.filter((item): item is StoredNotification => {
      if (!item) return false;
      const createdAt = new Date(item.createdAt).getTime();
      return (
        (expectedRead === undefined || item.isRead === expectedRead) &&
        (!type || item.type === type) &&
        (!searchTerm ||
          item.title.toLocaleLowerCase().includes(searchTerm) ||
          item.message.toLocaleLowerCase().includes(searchTerm)) &&
        createdAt >= start &&
        createdAt <= end
      );
    });

    return {
      notifications: filtered.slice((page - 1) * limit, page * limit),
      unRead: items.filter((item) => item && !item.isRead).length,
      pagination: {
        page: +page,
        limit: +limit,
        total: filtered.length,
        totalPages: Math.ceil(filtered.length / +limit),
      },
    };
  }

  async readNotification(
    actor: AccountActor,
    id: string,
  ): Promise<StoredNotification> {
    const notification = await this.getOwnedNotification(actor, id);
    const key = this.notificationKey(actor.accountType, actor.id, id);
    const ttl = await this.redis.getTTL(key);
    if (ttl <= 0) throw new NotFoundException('KhÃ´ng tÃ¬m tháº¥y thÃ´ng bÃ¡o');
    notification.isRead = true;
    await this.redis.setStrict(key, JSON.stringify(notification), ttl);
    return notification;
  }

  async deleteNotification(actor: AccountActor, id: string): Promise<void> {
    await this.getOwnedNotification(actor, id);
    await this.redis.delStrict(
      this.notificationKey(actor.accountType, actor.id, id),
    );
    await this.redis.zRemStrict(this.indexKey(actor.accountType, actor.id), id);
  }

  private async getOwnedNotification(
    actor: AccountActor,
    id: string,
  ): Promise<StoredNotification> {
    const raw = await this.redis.getStrict(
      this.notificationKey(actor.accountType, actor.id, id),
    );
    if (!raw) throw new NotFoundException('KhÃ´ng tÃ¬m tháº¥y thÃ´ng bÃ¡o');
    return JSON.parse(raw) as StoredNotification;
  }

  private indexKey(type: AccountType, accountId: string): string {
    return `notifications:${type.toLowerCase()}:${accountId}:index`;
  }

  private notificationKey(
    type: AccountType,
    accountId: string,
    id: string,
  ): string {
    return `notifications:${type.toLowerCase()}:${accountId}:${id}`;
  }
}
