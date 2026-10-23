import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, ILike, Repository } from 'typeorm';
import { NotificationDto, NotificationQueryDto } from './dto/notification.dto';
import { Notification } from './entities/notification.entity';
import { AccountActor, AccountType } from 'src/core/identity/account-type';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
  ) {}
  async createNotification(
    notification: NotificationDto,
  ): Promise<Notification> {
    const { recipientId, recipientType, ...content } = notification;
    if (!Object.values(AccountType).includes(recipientType))
      throw new BadRequestException('Cần loại người nhận');
    const newNotification = this.notificationRepository.create({
      ...content,
      userId: recipientType === AccountType.STAFF ? recipientId : null,
      patientAccountId:
        recipientType === AccountType.PATIENT ? recipientId : null,
    });
    return this.notificationRepository.save(newNotification);
  }

  async getNotifications(
    actor: AccountActor,
    query: NotificationQueryDto = new NotificationQueryDto(),
  ): Promise<{
    notifications: Notification[];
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
    const skip = (page - 1) * limit;
    const recipient =
      actor.accountType === AccountType.STAFF
        ? { userId: actor.id }
        : { patientAccountId: actor.id };
    const filters = {
      ...recipient,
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

    const [notifications, unRead, total] = await Promise.all([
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
          patientAccountId: true,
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
        where: { ...recipient, isRead: false },
      }),
      this.notificationRepository.count({
        where: search
          ? [
              { ...filters, title: ILike(`%${search}%`) },
              { ...filters, message: ILike(`%${search}%`) },
            ]
          : filters,
      }),
    ]);
    return {
      notifications,
      unRead,
      pagination: {
        page: +page,
        limit: +limit,
        total,
        totalPages: Math.ceil(total / +limit),
      },
    };
  }
  async readNotification(
    actor: AccountActor,
    id: number,
  ): Promise<Notification> {
    const recipient =
      actor.accountType === AccountType.STAFF
        ? { userId: actor.id }
        : { patientAccountId: actor.id };
    const result = await this.notificationRepository.update(
      { id, ...recipient },
      { isRead: true },
    );
    if (!result.affected)
      throw new NotFoundException('Không tìm thấy thông báo');
    return this.notificationRepository.findOneByOrFail({ id, ...recipient });
  }
}
