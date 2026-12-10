import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from '../../core/base/api-response';
import { PatientJwtGuard } from '../../core/guards/jwt.guard';
import { AccountType } from '../../core/identity/account-type';
import { AiChatDto } from './ai-chat.dto';
import { AiChatService } from './ai-chat.service';

@ApiTags('Patient AI Chat')
@ApiBearerAuth()
@Controller('ai/chat')
@UseGuards(PatientJwtGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class AiChatController {
  constructor(private readonly chatService: AiChatService) {}

  private owner(req: Request): string {
    if (req.user?.accountType !== AccountType.PATIENT) {
      throw new ForbiddenException(
        'Chỉ tài khoản bệnh nhân được sử dụng trợ lý.',
      );
    }
    return req.user.id;
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  async upload(@Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new ForbiddenException('Thiếu tệp đính kèm.');
    return ApiResponse.ok(await this.chatService.uploadDocument(req.user!.id, file, req.headers.authorization ?? '', req.user as any));
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Trao đổi triệu chứng và nhận gợi ý khoa khám' })
  async chat(@Req() req: Request, @Body() dto: AiChatDto) {
    return ApiResponse.ok(await this.chatService.chat(this.owner(req), dto, req.headers.authorization ?? '', req.user as typeof req.user & { authVersion: number }, true, true, dto.document_ids ?? []));
  }

  @Post('voice')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Nhận lời nói của bệnh nhân, phân luồng và gợi ý đặt lịch' })
  async voice(
    @Req() req: Request,
    @UploadedFile() file?: Express.Multer.File,
    @Body('conversation_id') conversationId?: string,
  ) {
    const accountId = this.owner(req);
    if (!file) throw new ForbiddenException('Thiếu tệp ghi âm.');
    const actor = req.user as typeof req.user & { authVersion: number };
    await this.chatService.syncUser(accountId, actor);
    const transcription = await this.chatService.processAudio(file, 'transcribe', req.headers.authorization ?? '') as {
      data?: { text?: string };
    };
    const recognizedText = transcription.data?.text?.trim();
    if (!recognizedText) throw new ForbiddenException('Không nhận diện được nội dung lời nói.');
    const response = await this.chatService.chat(
      accountId,
      { message: recognizedText, conversation_id: conversationId },
      req.headers.authorization ?? '',
      actor,
      true,
      true,
      [],
    );
    return ApiResponse.ok({ ...response, recognized_text: recognizedText });
  }

  @Delete(':conversationId')
  @ApiOperation({ summary: 'Xóa phiên trò chuyện với trợ lý' })
  async reset(
    @Req() req: Request,
    @Param('conversationId', new ParseUUIDPipe({ version: '4' }))
    conversationId: string,
  ) {
    return ApiResponse.ok(
      await this.chatService.reset(this.owner(req), conversationId, req.headers.authorization ?? '', req.user as typeof req.user & { authVersion: number }),
    );
  }
}
