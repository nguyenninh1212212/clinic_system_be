import {
  Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Post, StreamableFile, UploadedFile, UseInterceptors, Req, Res,
  UseGuards, UsePipes, ValidationPipe, Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiResponse } from '../../core/base/api-response';
import { JwtGuard } from '../../core/guards/jwt.guard';
import { AccountActor } from '../../core/identity/account-type';
import { UserRole } from '../../core/enums/commom.enum';
import { AiChatDto, ClinicalAnalysisDto, EmrDraftDto } from './ai-chat.dto';
import { AiChatService } from './ai-chat.service';
import { AiChatAsyncService } from './ai-chat-async.service';

type DoctorActor = AccountActor & { authVersion: number };
type AuthenticatedRequest = Request & { user?: DoctorActor };

@ApiTags('Clinic Staff AI Assistant')
@ApiBearerAuth()
@Controller('ai/assistant')
@UseGuards(JwtGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
export class DoctorAiChatController {
  constructor(private readonly chatService: AiChatService, private readonly asyncChat: AiChatAsyncService) {}

  private doctor(req: AuthenticatedRequest): DoctorActor {
    const allowedRoles = [UserRole.STAFF, UserRole.MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN];
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      throw new ForbiddenException('Tài khoản này không được phép sử dụng trợ lý AI.');
    }
    return req.user;
  }

  private clientSignal(response: Response) {
    const controller = new AbortController();
    const onClose = () => { if (!response.writableEnded) controller.abort(); };
    response.once('close', onClose);
    return { signal: controller.signal, dispose: () => response.off('close', onClose) };
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  async upload(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new ForbiddenException('Thiếu tệp đính kèm.');
    return ApiResponse.ok(await this.chatService.uploadDocument(this.doctor(req).id, file, req.headers.authorization ?? '', this.doctor(req)));
  }

  @Get('knowledge-bases')
  async listKnowledgeBases(@Req() req: AuthenticatedRequest, @Query('page') page = '1', @Query('limit') limit = '10') {
    const actor = this.doctor(req);
    const parsedPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 10));
    const result = await this.chatService.listKnowledgeBases(actor.id, req.headers.authorization ?? '', actor, parsedPage, parsedLimit);
    return ApiResponse.paginated(result);
  }

  @Post('knowledge-bases')
  async createKnowledgeBase(@Req() req: AuthenticatedRequest, @Body() body: { name: string; visibility: string }) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.createKnowledgeBase(actor.id, body, req.headers.authorization ?? '', actor));
  }

  @Delete('knowledge-bases/:knowledgeBaseId')
  async deleteKnowledgeBase(@Req() req: AuthenticatedRequest, @Param('knowledgeBaseId') knowledgeBaseId: string) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.deleteKnowledgeBase(actor.id, knowledgeBaseId, req.headers.authorization ?? '', actor));
  }

  @Delete('knowledge-bases/bulk-delete')
  async deleteKnowledgeBases(@Req() req: AuthenticatedRequest, @Body() body: { ids: string[] }) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.deleteKnowledgeBases(actor.id, body.ids, req.headers.authorization ?? '', actor));
  }

  @Get('knowledge-bases/:knowledgeBaseId/documents')
  async listKnowledgeDocuments(@Req() req: AuthenticatedRequest, @Param('knowledgeBaseId') knowledgeBaseId: string) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.listKnowledgeDocuments(actor.id, knowledgeBaseId, req.headers.authorization ?? '', actor));
  }

  @Post('knowledge-bases/:knowledgeBaseId/documents')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async uploadKnowledgeDocument(@Req() req: AuthenticatedRequest, @Param('knowledgeBaseId') knowledgeBaseId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new ForbiddenException('Thiếu tệp tải lên.');
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.uploadDocument(actor.id, file, req.headers.authorization ?? '', actor, knowledgeBaseId));
  }

  @Delete('knowledge-bases/:knowledgeBaseId/documents/:documentId')
  async deleteKnowledgeDocument(@Req() req: AuthenticatedRequest, @Param('knowledgeBaseId') knowledgeBaseId: string, @Param('documentId') documentId: string) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.deleteKnowledgeDocument(actor.id, knowledgeBaseId, documentId, req.headers.authorization ?? '', actor));
  }

  @Get('documents/:documentId/content')
  async documentContent(@Req() req: AuthenticatedRequest, @Param('documentId') documentId: string, @Res({ passthrough: true }) response: Response) {
    const actor = this.doctor(req);
    const file = await this.chatService.getDocumentContent(actor.id, documentId, req.headers.authorization ?? '', actor);
    response.setHeader('Content-Type', file.contentType);
    response.setHeader('Content-Disposition', file.contentDisposition);
    return new StreamableFile(file.content);
  }

  @Get('documents/:documentId/processing-status')
  async documentProcessingStatus(@Req() req: AuthenticatedRequest, @Param('documentId') documentId: string) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.getDocumentProcessingStatus(actor.id, documentId, req.headers.authorization ?? '', actor));
  }

  @Get('documents/:documentId/ocr-result')
  async ocrResult(@Req() req: AuthenticatedRequest, @Param('documentId') documentId: string) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.getOcrResult(actor.id, documentId, req.headers.authorization ?? '', actor));
  }

  @Post('documents/:documentId/ocr-result/review')
  async reviewOcr(@Req() req: AuthenticatedRequest, @Param('documentId') documentId: string, @Body() body: { text: string; fields?: Record<string, unknown>; verified: boolean }) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.reviewOcrResult(actor.id, documentId, body, req.headers.authorization ?? '', actor));
  }

  @Get('conversations')
  async conversations(@Req() req: AuthenticatedRequest) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.listConversations(actor.id, req.headers.authorization ?? '', actor));
  }

  @Get('conversations/:conversationId/messages')
  async conversationMessages(
    @Req() req: AuthenticatedRequest,
    @Param('conversationId') conversationId: string,
    @Query('limit') limit = '20',
    @Query('before') before?: string,
  ) {
    const actor = this.doctor(req);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    return ApiResponse.ok(await this.chatService.listConversationMessages(
      actor.id, conversationId, req.headers.authorization ?? '', actor, pageSize, before,
    ));
  }

  @Delete('conversations/:conversationId')
  async deleteConversation(@Req() req: AuthenticatedRequest, @Param('conversationId') conversationId: string) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.chatService.deleteConversation(actor.id, conversationId, req.headers.authorization ?? '', actor));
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

  @Post('clinical/analyze')
  @HttpCode(200)
  @ApiOperation({ summary: 'TÃ³m táº¯t riÃªng bá»‡nh Ã¡n vÃ  kiáº¿n thá»©c y khoa cÃ³ trá»ng dáº«n' })
  async clinicalAnalyze(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) response: Response,
                        @Body() dto: ClinicalAnalysisDto) {
    const actor = this.doctor(req);
    const client = this.clientSignal(response);
    try {
      return ApiResponse.ok(await this.chatService.analyzeClinicalContext(
        actor.id, dto, req.headers.authorization ?? '', actor, client.signal,
      ));
    } finally {
      client.dispose();
    }
  }

  @Post('async')
  @HttpCode(202)
  async submitAsyncChat(@Req() req: AuthenticatedRequest, @Body() dto: AiChatDto) {
    const actor = this.doctor(req);
    return ApiResponse.ok(await this.asyncChat.submit(
      actor.id, dto, req.headers.authorization ?? '', actor, false, true, dto.document_ids ?? [],
    ));
  }

  @Get('jobs/:jobId')
  async getAsyncChatStatus(@Req() req: AuthenticatedRequest, @Param('jobId') jobId: string) {
    return ApiResponse.ok(await this.asyncChat.getStatus(this.doctor(req).id, jobId));
  }

  @Post('jobs/:jobId/cancel')
  async cancelAsyncChat(@Req() req: AuthenticatedRequest, @Param('jobId') jobId: string) {
    return ApiResponse.ok(await this.asyncChat.cancel(this.doctor(req).id, jobId));
  }

  @Post('emr/draft')
  @ApiOperation({ summary: 'Tạo bản nháp bệnh án điện tử từ ghi chú khám' })
  async draftEmr(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) response: Response, @Body() dto: EmrDraftDto) {
    this.doctor(req);
    const client = this.clientSignal(response);
    try { return ApiResponse.ok(await this.chatService.draftEmr(dto, req.headers.authorization ?? '', client.signal)); }
    finally { client.dispose(); }
  }

  @Post('audio/transcribe')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  async transcribeAudio(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) response: Response, @UploadedFile() file?: Express.Multer.File) {
    this.doctor(req);
    if (!file) throw new ForbiddenException('Thiếu tệp âm thanh.');
    const client = this.clientSignal(response);
    try { return ApiResponse.ok(await this.chatService.processAudio(file, 'transcribe', req.headers.authorization ?? '', 'en', 'vi', client.signal)); }
    finally { client.dispose(); }
  }

  @Post('audio/translate')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  async translateAudio(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
    @UploadedFile() file?: Express.Multer.File,
    @Body('target_language') targetLanguage = 'en',
    @Body('source_language') sourceLanguage = 'vi',
  ) {
    this.doctor(req);
    if (!file) throw new ForbiddenException('Thiếu tệp âm thanh.');
    if (!['vi', 'en'].includes(targetLanguage) || !['vi', 'en'].includes(sourceLanguage) || targetLanguage === sourceLanguage) throw new ForbiddenException('Hãy chọn cặp ngôn ngữ Việt–Anh hợp lệ.');
    const client = this.clientSignal(response);
    try { return ApiResponse.ok(await this.chatService.processAudio(file, 'translate', req.headers.authorization ?? '', targetLanguage, sourceLanguage, client.signal)); }
    finally { client.dispose(); }
  }
}
