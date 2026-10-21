import {
  Controller,
  Get,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { NotificationsService } from './notifications.service';
import { NotificationQueryDto } from './dto/notification.dto';
import { JwtPayloadDto } from '../auth/dto/jwt.dto';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @UseGuards(JwtGuard)
  @Get()
  async getNotifications(
    @Req() req: { user: JwtPayloadDto },
    @Query() query: NotificationQueryDto,
  ) {
    return this.notificationsService.getNotifications(req.user.id, query);
  }
  @UseGuards(JwtGuard)
  @Put('/:id/read')
  async readNotification(
    @Req() req: { user: JwtPayloadDto },
    @Param('id') id: number,
  ) {
    return this.notificationsService.readNotification(req.user.id, id);
  }
}
