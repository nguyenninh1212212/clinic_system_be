import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { AiChatRecommendationsService } from './ai-chat-recommendations.service';
import { AiChatPatientContextService } from './ai-chat-patient-context.service';
import {
  AiChatDto,
  AiChatResponse,
  BookingRecommendation,
} from './ai-chat.dto';

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);
  constructor(
    private readonly config: ConfigService,
    private readonly recommendations: AiChatRecommendationsService,
    @Optional() private readonly patientContext?: AiChatPatientContextService,
  ) {}

  // A public conversation ID is scoped to its authenticated owner. Never accept
  // or expose the AI service's actual session key in the patient API.
  private sessionKey(accountId: string, conversationId: string): string {
    return createHash('sha256')
      .update(JSON.stringify(['patient-chat', accountId, conversationId]))
      .digest('hex');
  }

  private async request(
    path: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<unknown> {
    const base = (
      this.config.get<string>('AI_SERVICE_URL') ||
      'http://127.0.0.1:8000/api/v1'
    ).replace(/\/+$/, '');
    const configuredTimeout = Number(
      this.config.get('AI_SERVICE_TIMEOUT_MS') ?? 60000,
    );
    const timeout =
      Number.isFinite(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 60000;
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new GatewayTimeoutException(`AI service request timed out: ${error.message}`);
      }
      throw new ServiceUnavailableException(
        `AI service connection failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!response.ok) {
      const rawBody = await response.text();
      let upstreamBody: unknown;
      try { upstreamBody = rawBody ? JSON.parse(rawBody) : undefined; } catch { upstreamBody = undefined; }
      const body = upstreamBody && typeof upstreamBody === 'object'
        ? upstreamBody as { message?: unknown; detail?: unknown; error?: { message?: unknown; code?: unknown; request_id?: unknown } | string }
        : undefined;
      const upstreamMessage = typeof body?.error === 'object' && typeof body.error?.message === 'string'
        ? body.error.message
        : typeof body?.message === 'string'
          ? body.message
          : typeof body?.detail === 'string'
            ? body.detail
            : typeof body?.error === 'string'
              ? body.error
              : rawBody.slice(0, 1000) || response.statusText || `AI service returned HTTP ${response.status}`;
      const upstreamCode = typeof body?.error === 'object' && typeof body.error?.code === 'string'
        ? body.error.code
        : undefined;
      const requestId = typeof body?.error === 'object' && typeof body.error?.request_id === 'string'
        ? body.error.request_id
        : response.headers.get('x-request-id') || undefined;
      throw new HttpException({
        statusCode: response.status,
        error: response.statusText || 'AI service error',
        message: upstreamMessage,
        ...(upstreamCode ? { upstreamCode } : {}),
        ...(requestId ? { requestId } : {}),
      }, response.status);
    }
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw new BadGatewayException('Phản hồi của trợ lý không hợp lệ.');
    }
  }

  private async syncUser(
    accountId: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string },
  ): Promise<void> {
    const serviceSecret = this.config.get<string>('AI_SERVICE_SYNC_SECRET');
    if (!serviceSecret) {
      throw new ServiceUnavailableException('AI user synchronization is not configured.');
    }
    await this.request(`/internal/users/${accountId}`, 'PUT', {
      email: principal.email || null,
      fullName: principal.fullName,
      role: principal.role,
      staffCategory: principal.staffCategory ?? 'MEDICAL_STAFF',
      accountType: principal.accountType,
      authVersion: principal.authVersion,
      active: true,
    }, { 'X-Service-Token': serviceSecret });
  }

  async chat(
    accountId: string,
    dto: AiChatDto,
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string },
    allowBookingRecommendation = true,
    useRag = true,
    documentIds: string[] = [],
  ): Promise<AiChatResponse> {
    await this.syncUser(accountId, principal);
    const conversationId = dto.conversation_id ?? randomUUID();
    const authorizedContext = principal.accountType === 'PATIENT'
      ? await this.patientContext?.getAuthorizedContext(accountId, dto.message)
      : undefined;
    const availableSpecialties = await this.recommendations.listNames();
    const envelope = (await this.request('/chat', 'POST', {
      message: dto.message,
      conversation_id: conversationId,
      available_specialties: availableSpecialties,
      use_rag: useRag,
      document_ids: documentIds,
      ...(authorizedContext ? { authorized_context: authorizedContext } : {}),
    }, { Authorization: authorization, ...(authorizedContext ? { 'X-Service-Token': this.config.get<string>('AI_SERVICE_SYNC_SECRET') || '' } : {}) })) as {
      data?: {
        answer?: string;
        conversation_id?: string;
        disclaimer?: string;
        triage?: {
          urgency: 'emergency' | 'urgent' | 'routine' | 'unknown';
          symptoms: string[];
          reason: string;
          recommended_action: string;
          suggested_department: string | null;
          triage_source: string;
          intent: 'medical_question' | 'hospital_info' | 'patient_record' | 'symptoms' | 'appointment' | 'other';
        };
      };
    } | null;
    const structuredTriage = envelope?.data?.triage;
    const result = envelope?.data?.answer !== undefined
      ? {
          conversation_id: envelope.data.conversation_id ?? conversationId,
          status: structuredTriage?.urgency === 'emergency' ? 'emergency' : 'completed',
          message: envelope.data.answer,
          symptoms: structuredTriage?.symptoms ?? [],
          finished: false,
          llm_used: true,
          warning: null,
          triage: structuredTriage,
          department_triage: structuredTriage
            ? {
                suggested_department: structuredTriage.suggested_department,
                score: 0,
                departments: structuredTriage.suggested_department
                  ? [{ department: structuredTriage.suggested_department, score: 0, diseases: [] }]
                  : [],
                diseases: [],
                status: structuredTriage.suggested_department ? 'suggested' : structuredTriage.urgency,
              }
            : null,
        }
      : envelope as unknown as AiChatResponse | null;
    if (
      !result ||
      typeof result.message !== 'string' ||
      typeof result.status !== 'string' ||
      typeof result.finished !== 'boolean'
    ) {
      throw new BadGatewayException('Trợ lý chưa trả về phản hồi hợp lệ.');
    }
    let bookingRecommendation: BookingRecommendation | null = null;
    const triage = result.department_triage;
    if (
      allowBookingRecommendation &&
      ['symptoms', 'appointment'].includes(result.triage?.intent ?? 'other') &&
      (result.finished ||
        ['completed', 'question_limit_reached', 'ended'].includes(
          result.status,
        )) &&
      result.status !== 'emergency' &&
      result.triage?.urgency !== 'unknown' &&
      result.triage?.urgency !== 'emergency' &&
      triage?.status === 'suggested' &&
      triage.suggested_department
    ) {
      try {
        bookingRecommendation = await this.recommendations.suggest(
          triage.suggested_department,
        );
      } catch {
        // Preserve the completed AI result even when the doctor directory fails.
        this.logger.warn('Doctor recommendations are temporarily unavailable');
        bookingRecommendation = {
          status: 'unavailable',
          specialty: null,
          doctors: [],
          message:
            'Đã có kết quả tư vấn nhưng chưa tải được danh sách bác sĩ. Vui lòng xem danh mục bác sĩ hoặc liên hệ phòng khám.',
        };
      }
    }
    return {
      ...result,
      conversation_id: conversationId,
      booking_recommendation: bookingRecommendation,
    };
  }

  async uploadDocument(accountId: string, file: Express.Multer.File, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }): Promise<unknown> {
    await this.syncUser(accountId, principal);
    const base = (this.config.get<string>('AI_SERVICE_URL') || 'http://127.0.0.1:8002/api/v1').replace(/\/+$/, '');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);
    const response = await fetch(`${base}/documents/upload`, { method: 'POST', headers: { Authorization: authorization }, body: form, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new BadGatewayException('Không thể tải hoặc xử lý tệp đính kèm.');
    const payload = await response.json() as { data?: unknown };
    return payload?.data ?? payload;
  }

  async reset(
    accountId: string,
    conversationId: string,
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number },
  ) {
    await this.syncUser(accountId, principal);
    await this.request(
      `/conversations/${conversationId}`,
      'DELETE',
      undefined,
      { Authorization: authorization },
    );
    return { conversation_id: conversationId, status: 'reset' };
  }
}
