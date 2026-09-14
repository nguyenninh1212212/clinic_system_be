import { Controller, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @UseGuards(JwtGuard)
  @Get()
  async getNotifications(@Req() req, @Query('page') page: string = '1', @Query('limit') limit: string = '5') {
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

    return this.notificationsService.getNotifications(req.user.id, pageNum, limitNum);
  }
  @UseGuards(JwtGuard)
  @Put('/:id/read')
  async readNotification(@Req() req, @Param('id') id: number) {
    return this.notificationsService.readNotification(req.user.id, id);
  }
}
