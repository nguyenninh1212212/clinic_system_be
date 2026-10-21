import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, ILike, Repository } from 'typeorm';
import { NotificationDto, NotificationQueryDto } from './dto/notification.dto';
import { Notification } from './entities/notification.entity';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
  ) {}
  async createNotification(
    notification: NotificationDto,
  ): Promise<Notification> {
    const newNotification = this.notificationRepository.create(notification);
    return this.notificationRepository.save(newNotification);
  }

  async getNotifications(
    userId: string,
    query: NotificationQueryDto = new NotificationQueryDto(),
  ): Promise<{ notifications: Notification[]; unRead: number }> {
    const {
      page = 1,
      limit = 5,
      isRead,
      type,
      search,
      dateFrom,
      dateTo,
    } = query;
    const skip = (page - 1) * limit;
    const filters = {
      userId,
      ...(isRead !== undefined && {
        isRead: isRead === true || isRead === ('true' as any),
      }),
      ...(type && { type }),
      ...(dateFrom || dateTo
        ? {
            createdAt: Between(
              dateFrom ? new Date(dateFrom) : new Date(0),
              dateTo
                ? new Date(`${dateTo}T23:59:59.999`)
                : new Date('9999-12-31'),
            ),
          }
        : {}),
    };

    const [notifications, unRead] = await Promise.all([
      this.notificationRepository.find({
        where: search
          ? [
              { ...filters, title: ILike(`%${search}%`) },
              { ...filters, message: ILike(`%${search}%`) },
            ]
          : filters,
        select: {
          id: true,
          userId: true,
          title: true,
          message: true,
          type: true,
          link: true,
          isRead: true,
          createdAt: true,
        },
        order: { createdAt: 'DESC' },
        skip,
        take: limit,
      }),
      this.notificationRepository.count({
        where: { userId, isRead: false },
      }),
    ]);
    return { notifications, unRead };
  }
  async readNotification(userId: string, id: number): Promise<Notification> {
    await this.notificationRepository.update(id, { isRead: true, userId });
    const data = await this.notificationRepository.findOne({
      where: { id, userId },
      select: {
        id: true,
        userId: true,
        title: true,
        message: true,
        type: true,
        link: true,
        isRead: true,
        createdAt: true,
      },
    });
    if (!data) {
      throw new Error('Notification not found');
    }
    return data;
  }
}
