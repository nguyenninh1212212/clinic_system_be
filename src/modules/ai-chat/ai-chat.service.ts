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
import { createCipheriv, createDecipheriv, createHash, randomUUID } from 'node:crypto';
import { RedisService } from '../../core/cache/redis-cache.service';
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
    @Optional() private readonly redis?: RedisService,
  ) {}

  // A public conversation ID is scoped to its authenticated owner. Never accept
  // or expose the AI service's actual session key in the patient API.
  private conversationCipherKey(accountId: string): Buffer {
    const secret = this.config.get<string>('AI_SERVICE_SYNC_SECRET') || '';
    if (!secret) throw new ServiceUnavailableException('AI user synchronization is not configured.');
    return createHash('sha256').update(JSON.stringify(['patient-chat', accountId, secret])).digest().subarray(0, 16);
  }

  private sessionKey(accountId: string, conversationId: string): string {
    const cipher = createCipheriv('aes-128-ecb', this.conversationCipherKey(accountId), null);
    cipher.setAutoPadding(false);
    const bytes = Buffer.from(conversationId.replaceAll('-', ''), 'hex');
    if (bytes.length !== 16) throw new BadGatewayException('Invalid public conversation ID.');
    const hex = Buffer.concat([cipher.update(bytes), cipher.final()]).toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  private publicConversationId(accountId: string, sessionId: string): string {
    const decipher = createDecipheriv('aes-128-ecb', this.conversationCipherKey(accountId), null);
    decipher.setAutoPadding(false);
    const bytes = Buffer.from(sessionId.replaceAll('-', ''), 'hex');
    if (bytes.length !== 16) throw new BadGatewayException('Invalid AI conversation ID.');
    const hex = Buffer.concat([decipher.update(bytes), decipher.final()]).toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  private async request(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    body?: unknown,
    extraHeaders: Record<string, string> = {},
    signal?: AbortSignal,
  ): Promise<unknown> {
    const base = (
      this.config.get<string>('AI_SERVICE_URL') ||
      'http://127.0.0.1:8000/api/v1'
    ).replace(/\/+$/, '');
    const configuredTimeout = Number(
      this.config.get('AI_SERVICE_TIMEOUT_MS') ?? 300000,
    );
    const timeout =
      Number.isFinite(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 300000;
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
        body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        this.logger.warn(`AI service request timed out for ${method} ${path}`);
        throw new GatewayTimeoutException('AI service request timed out.');
      }
      this.logger.warn(`AI service connection failed for ${method} ${path}`);
      throw new ServiceUnavailableException('AI service is temporarily unavailable.');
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
      const statusCode = response.status >= 500 && response.status !== 503 ? 502 : response.status;
      throw new HttpException({
        statusCode,
        error: response.statusText || 'AI service error',
        message: upstreamMessage,
        ...(upstreamCode ? { upstreamCode } : {}),
        ...(requestId ? { requestId } : {}),
      }, statusCode);
    }
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw new BadGatewayException('Phản hồi của trợ lý không hợp lệ.');
    }
  }

  async syncUser(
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
    signal?: AbortSignal,
    onProgress?: (stage: string, label: string) => Promise<void>,
    workflowJobId?: string,
  ): Promise<AiChatResponse> {
    await this.syncUser(accountId, principal);
    const conversationId = dto.conversation_id ?? randomUUID();
    const aiConversationId = principal.accountType === 'PATIENT'
      ? this.sessionKey(accountId, conversationId)
      : conversationId;
    const authorizedContext = await this.patientContext?.getAuthorizedContext(
      accountId, dto.message, principal.accountType === 'PATIENT',
    );
    const availableSpecialties = await this.recommendations.listNames();
    await onProgress?.('workflow', 'Bộ điều phối đang tiếp nhận và phân loại yêu cầu');
    const envelope = (await this.request('/chat', 'POST', {
      message: dto.message,
      conversation_id: aiConversationId,
      available_specialties: availableSpecialties,
      use_rag: dto.use_rag ?? useRag,
      use_llm: principal.accountType === 'PATIENT' ? true : (dto.use_llm ?? true),
      thinking_mode: dto.thinking_mode ?? false,
      document_ids: documentIds,
      ...(authorizedContext ? { authorized_context: authorizedContext } : {}),
    }, {
      Authorization: authorization,
      ...(authorizedContext ? { 'X-Service-Token': this.config.get<string>('AI_SERVICE_SYNC_SECRET') || '' } : {}),
      ...(onProgress ? {
        'X-Workflow-Job-Id': workflowJobId || '',
        'X-Workflow-Progress-Token': this.config.get<string>('AI_SERVICE_SYNC_SECRET') || '',
      } : {}),
    }, signal)) as {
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
      metadata?: {
        llm_used?: boolean;
        sources?: { document_id: string; filename: string; score: number; verified: boolean | null; source_status: string }[];
        agents?: string[];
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
          llm_used: envelope?.metadata?.llm_used ?? true,
          sources: envelope?.metadata?.sources ?? [],
          agents: envelope?.metadata?.agents ?? [],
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
    await this.invalidateConversationCache(accountId, conversationId);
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

  async draftEmr(dto: { notes: string; medical_history?: string }, authorization: string, signal?: AbortSignal) {
    return this.request('/emr/draft', 'POST', dto, { Authorization: authorization }, signal) as Promise<{
      draft: Record<string, string | string[]>; model: string; review_required: true; saved: false;
    }>;
  }

  async analyzeClinicalContext(
    accountId: string,
    dto: { patient_id: string; question: string },
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string },
    signal?: AbortSignal,
  ) {
    await this.syncUser(accountId, principal);
    return this.request('/ai/clinical/analyze', 'POST', dto, { Authorization: authorization }, signal);
  }

  async processAudio(file: Express.Multer.File, mode: 'transcribe' | 'translate', authorization: string, targetLanguage = 'en', sourceLanguage = 'vi', signal?: AbortSignal) {
    const base = (this.config.get<string>('AI_SERVICE_URL') || 'http://127.0.0.1:8002/api/v1').replace(/\/+$/, '');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname || 'recording.wav');
    if (mode === 'translate') form.append('target_language', targetLanguage);
    if (mode === 'translate') form.append('source_language', sourceLanguage);
    let response: Response;
    try {
      response = await fetch(`${base}/audio/${mode}`, { method: 'POST', headers: { Authorization: authorization }, body: form, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(300000)]) : AbortSignal.timeout(300000) });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ServiceUnavailableException(`AI audio service connection failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const payload = await response.json().catch(() => ({})) as { data?: unknown; error?: { message?: string }; detail?: string };
    if (!response.ok) throw new HttpException(
      typeof payload.error?.message === 'string' ? payload.error.message : payload.detail || 'AI audio processing failed',
      response.status,
    );
    return payload;
  }

  async uploadDocument(accountId: string, file: Express.Multer.File, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }, knowledgeBaseId?: string): Promise<unknown> {
    await this.syncUser(accountId, principal);
    const base = (this.config.get<string>('AI_SERVICE_URL') || 'http://127.0.0.1:8002/api/v1').replace(/\/+$/, '');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);
    const uploadPath = knowledgeBaseId ? `/rag/knowledge-bases/${knowledgeBaseId}/documents` : '/documents/upload';
    const response = await fetch(`${base}${uploadPath}`, { method: 'POST', headers: { Authorization: authorization }, body: form, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new BadGatewayException(response.statusText);
    const payload = await response.json() as { data?: unknown };
    if (knowledgeBaseId) await this.invalidateKnowledgeDocuments(knowledgeBaseId);
    return payload?.data ?? payload;
  }

  async listKnowledgeBases(accountId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }, page = 1, limit = 10) {
    const cacheKey = await this.knowledgeBaseListCacheKey(accountId, principal, page, limit);
    const cached = await this.readCache<{ data: Array<{ id: string; name: string; visibility: string; can_manage: boolean }>; pagination: { page: number; limit: number; total: number; totalPages: number } }>(cacheKey);
    if (cached) return cached;
    await this.syncUser(accountId, principal);
    const result = await this.request(`/rag/knowledge-bases?page=${page}&limit=${limit}`, 'GET', undefined, { Authorization: authorization }) as {
      data?: Array<{ id: string; name: string; visibility: string; can_manage: boolean }>;
      metadata?: { pagination?: { page: number; limit: number; total: number; totalPages: number } };
    } | null;
    const response = {
      data: result?.data ?? [],
      pagination: result?.metadata?.pagination ?? { page, limit, total: 0, totalPages: 0 },
    };
    await this.writeCache(cacheKey, response, 30);
    return response;
  }

  async createKnowledgeBase(accountId: string, body: { name: string; visibility: string }, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    const response = await this.request('/rag/knowledge-bases', 'POST', body, { Authorization: authorization });
    await this.invalidateKnowledgeBaseList();
    return response;
  }

  async deleteKnowledgeBase(accountId: string, knowledgeBaseId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    await this.request(`/rag/knowledge-bases/${knowledgeBaseId}`, 'DELETE', undefined, { Authorization: authorization });
    await this.invalidateKnowledgeBaseList();
    await this.invalidateKnowledgeDocuments(knowledgeBaseId);
    return { id: knowledgeBaseId, deleted: true };
  }

  async deleteKnowledgeBases(accountId: string, ids: string[], authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    const response = await this.request('/rag/knowledge-bases/bulk-delete', 'DELETE', { ids }, { Authorization: authorization }) as { data?: { deleted_ids?: string[] } } | null;
    await this.invalidateKnowledgeBaseList();
    const deletedIds = response?.data?.deleted_ids ?? ids;
    await Promise.all(deletedIds.map((id) => this.invalidateKnowledgeDocuments(id)));
    return deletedIds;
  }

  async listKnowledgeDocuments(accountId: string, knowledgeBaseId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    const cacheKey = await this.knowledgeDocumentsCacheKey(accountId, principal, knowledgeBaseId);
    const cached = await this.readCache<unknown[]>(cacheKey);
    if (cached) return cached;
    await this.syncUser(accountId, principal);
    const documents = await this.request(`/rag/knowledge-bases/${knowledgeBaseId}/documents`, 'GET', undefined, { Authorization: authorization });
    await this.writeCache(cacheKey, documents, 10);
    return documents;
  }

  async deleteKnowledgeDocument(accountId: string, knowledgeBaseId: string, documentId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    await this.request(`/rag/knowledge-bases/${knowledgeBaseId}/documents/${documentId}`, 'DELETE', undefined, { Authorization: authorization });
    await this.invalidateKnowledgeDocuments(knowledgeBaseId);
    return { id: documentId, deleted: true };
  }

  async getDocumentProcessingStatus(accountId: string, documentId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    return this.request(`/documents/${documentId}/processing-status`, 'GET', undefined, { Authorization: authorization });
  }

  async getOcrResult(accountId: string, documentId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    return this.request(`/documents/${documentId}/ocr-result`, 'GET', undefined, { Authorization: authorization });
  }

  async reviewOcrResult(accountId: string, documentId: string, body: { text: string; fields?: Record<string, unknown>; verified: boolean }, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    return this.request(`/documents/${documentId}/ocr-result/review`, 'POST', body, { Authorization: authorization });
  }

  async getDocumentContent(accountId: string, documentId: string, authorization: string, principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string }) {
    await this.syncUser(accountId, principal);
    const base = (this.config.get<string>('AI_SERVICE_URL') || 'http://127.0.0.1:8002/api/v1').replace(/\/+$/, '');
    let response: Response;
    try {
      response = await fetch(`${base}/documents/${documentId}/content`, {
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(60000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(`AI document connection failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!response.ok) {
      const body = await response.text();
      throw new HttpException(body.slice(0, 1000) || 'Unable to retrieve the document', response.status);
    }
    return {
      content: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'application/octet-stream',
      contentDisposition: response.headers.get('content-disposition') || 'attachment',
    };
  }

  async listConversations(
    accountId: string,
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string },
  ) {
    const cacheKey = this.conversationListCacheKey(accountId);
    const cached = await this.readCache<Array<{ id: string; title: string | null; created_at: string }>>(cacheKey);
    if (cached) return cached;
    await this.syncUser(accountId, principal);
    const response = await this.request('/conversations', 'GET', undefined, { Authorization: authorization }) as {
      data?: Array<{ id: string; title: string | null; created_at: string }>;
    } | null;
    const conversations = (response?.data ?? []).map((conversation) => principal.accountType === 'PATIENT'
      ? { ...conversation, id: this.publicConversationId(accountId, conversation.id) }
      : conversation);
    await this.writeCache(cacheKey, conversations, 15);
    return conversations;
  }

  async listConversationMessages(
    accountId: string,
    conversationId: string,
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string },
    limit = 20,
    before?: string,
  ) {
    const cacheKey = this.conversationMessagesCacheKey(accountId, conversationId, limit, before);
    const cached = await this.readCache<{ messages: unknown[]; nextCursor: string | null; hasMore: boolean }>(cacheKey);
    if (cached) return cached;
    await this.syncUser(accountId, principal);
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set('before', before);
    const response = await this.request(
      `/conversations/${encodeURIComponent(principal.accountType === 'PATIENT' ? this.sessionKey(accountId, conversationId) : conversationId)}/messages?${params.toString()}`,
      'GET', undefined, { Authorization: authorization },
    ) as { data?: { messages: unknown[]; nextCursor: string | null; hasMore: boolean } } | null;
    const messages = response?.data ?? { messages: [], nextCursor: null, hasMore: false };
    await this.writeCache(cacheKey, messages, 15);
    return messages;
  }

  async deleteConversation(
    accountId: string,
    conversationId: string,
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string },
  ) {
    await this.syncUser(accountId, principal);
    const internalId = principal.accountType === 'PATIENT' ? this.sessionKey(accountId, conversationId) : conversationId;
    await this.request(`/conversations/${encodeURIComponent(internalId)}`, 'DELETE', undefined, { Authorization: authorization });
    await this.invalidateConversationCache(accountId, conversationId);
    return { id: conversationId, deleted: true };
  }

  private conversationListCacheKey(accountId: string) { return `ai-chat:cache:${accountId}:conversations`; }
  private cacheActorKey(principal: { role: string; staffCategory?: string; authVersion: number }) {
    return `${principal.role}:${principal.staffCategory ?? 'none'}:${principal.authVersion}`;
  }
  private async knowledgeBaseListCacheKey(accountId: string, principal: { role: string; staffCategory?: string; authVersion: number }, page: number, limit: number) {
    const version = await this.redis?.get('ai-chat:cache:knowledge-bases:version') ?? '0';
    return `ai-chat:cache:${accountId}:kb-list:${this.cacheActorKey(principal)}:v${version}:${page}:${limit}`;
  }
  private async knowledgeDocumentsCacheKey(accountId: string, principal: { role: string; staffCategory?: string; authVersion: number }, knowledgeBaseId: string) {
    const version = await this.redis?.get(`ai-chat:cache:knowledge-base:${knowledgeBaseId}:documents:version`) ?? '0';
    return `ai-chat:cache:${accountId}:kb-documents:${knowledgeBaseId}:${this.cacheActorKey(principal)}:v${version}`;
  }
  private async invalidateKnowledgeBaseList() {
    try { await this.redis?.incrementWithExpiry('ai-chat:cache:knowledge-bases:version', 86400); }
    catch { this.logger.warn('Could not invalidate the knowledge-base list cache'); }
  }
  private async invalidateKnowledgeDocuments(knowledgeBaseId: string) {
    try { await this.redis?.incrementWithExpiry(`ai-chat:cache:knowledge-base:${knowledgeBaseId}:documents:version`, 86400); }
    catch { this.logger.warn('Could not invalidate the knowledge-document list cache'); }
  }
  private conversationMessagesCacheKey(accountId: string, conversationId: string, limit: number, before?: string) {
    return `ai-chat:cache:${accountId}:conversation:${conversationId}:messages:${limit}:${before ?? 'latest'}`;
  }
  private async readCache<T>(key: string): Promise<T | null> {
    try {
      const value = await this.redis?.get(key);
      return value ? JSON.parse(value) as T : null;
    } catch { return null; }
  }
  private async writeCache<T>(key: string, value: T, ttlSeconds: number) {
    try { await this.redis?.set(key, JSON.stringify(value), ttlSeconds); }
    catch { /* Cache is an optimization; preserve the AI service as source of truth. */ }
  }

  private async invalidateConversationCache(accountId: string, conversationId: string) {
    if (!this.redis) return;
    await this.redis.del(this.conversationListCacheKey(accountId));
    const keys = await this.redis.keys(`ai-chat:cache:${accountId}:conversation:${conversationId}:messages:*`);
    if (keys.length) await this.redis.del(...keys);
  }

  async reset(
    accountId: string,
    conversationId: string,
    authorization: string,
    principal: { email?: string; fullName: string; role: string; accountType: string; authVersion: number },
  ) {
    await this.syncUser(accountId, principal);
    await this.request(
      `/conversations/${this.sessionKey(accountId, conversationId)}`,
      'DELETE',
      undefined,
      { Authorization: authorization },
    );
    await this.invalidateConversationCache(accountId, conversationId);
    return { conversation_id: conversationId, status: 'reset' };
  }
}
