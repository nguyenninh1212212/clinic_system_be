import {
  Controller,
  Get,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AnyAccountJwtGuard } from 'src/core/guards/jwt.guard';
import { NotificationsService } from './notifications.service';
import { NotificationQueryDto } from './dto/notification.dto';
import { AccountActor } from 'src/core/identity/account-type';
import { JwtPayloadDto } from '../auth/dto/jwt.dto';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @UseGuards(AnyAccountJwtGuard)
  @Get()
  async getNotifications(
    @Req() req: { user: AccountActor },
    @Query() query: NotificationQueryDto,
  ) {
    return this.notificationsService.getNotifications(req.user, query);
  }
  @UseGuards(AnyAccountJwtGuard)
  @Put('/:id/read')
  async readNotification(
    @Req() req: { user: AccountActor },
    @Param('id') id: number,
  ) {
    return this.notificationsService.readNotification(req.user, id);
  }
}
