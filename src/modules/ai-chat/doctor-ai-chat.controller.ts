import {
  Body, Controller, ForbiddenException, HttpCode, Post, UploadedFile, UseInterceptors, Req,
  UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from '../../core/base/api-response';
import { JwtGuard } from '../../core/guards/jwt.guard';
import { AccountActor } from '../../core/identity/account-type';
import { UserRole } from '../../core/enums/commom.enum';
import { AiChatDto } from './ai-chat.dto';
import { AiChatService } from './ai-chat.service';

type DoctorActor = AccountActor & { authVersion: number };
type AuthenticatedRequest = Request & { user?: DoctorActor };

@ApiTags('Clinic Staff AI Assistant')
@ApiBearerAuth()
@Controller('ai/assistant')
@UseGuards(JwtGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
export class DoctorAiChatController {
  constructor(private readonly chatService: AiChatService) {}

  private doctor(req: AuthenticatedRequest): DoctorActor {
    const allowedRoles = [UserRole.STAFF, UserRole.MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN];
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      throw new ForbiddenException('Tài khoản này không được phép sử dụng trợ lý AI.');
    }
    return req.user;
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  async upload(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new ForbiddenException('Thiếu tệp đính kèm.');
    return ApiResponse.ok(await this.chatService.uploadDocument(this.doctor(req).id, file, req.headers.authorization ?? '', this.doctor(req)));
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Trợ lý tham khảo dành cho nhân viên phòng khám' })
  async chat(@Req() req: AuthenticatedRequest, @Body() dto: AiChatDto) {
    const doctor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.chat(
      doctor.id, dto, req.headers.authorization ?? '', doctor, false, true, dto.document_ids ?? [],
    ));
  }
}
