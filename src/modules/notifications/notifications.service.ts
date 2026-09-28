import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, UpdateResult } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { NotificationDto } from './dto/notification.dto';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
  ) {}
  async createNotification(notification: NotificationDto): Promise<Notification> {
    const newNotification = this.notificationRepository.create(notification);
    return this.notificationRepository.save(newNotification);
  }

  async getNotifications(
    userId: string,
    page: number = 1,
    limit: number = 5,
  ): Promise<{ notifications: Notification[]; unRead: number }> {
    const skip = (page - 1) * limit;

    const [notifications, unRead] = await Promise.all([
      this.notificationRepository.find({
        where: { userId },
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
