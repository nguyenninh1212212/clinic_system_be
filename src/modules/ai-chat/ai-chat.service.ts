import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { AiChatRecommendationsService } from './ai-chat-recommendations.service';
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
    method: 'POST' | 'DELETE',
    body?: unknown,
  ): Promise<unknown> {
    const base = (
      this.config.get<string>('AI_SERVICE_URL') ||
      'http://127.0.0.1:8002/api/v1'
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
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new GatewayTimeoutException(
          'Trợ lý đang phản hồi chậm. Vui lòng thử lại sau.',
        );
      }
      throw new ServiceUnavailableException(
        'Chưa kết nối được trợ lý. Vui lòng thử lại sau.',
      );
    }
    if (!response.ok) {
      // Do not forward model paths, internal URLs or patient data in upstream errors.
      if (response.status === 503 || response.status === 429) {
        throw new ServiceUnavailableException(
          'Trợ lý đang bận hoặc chưa sẵn sàng. Vui lòng thử lại sau.',
        );
      }
      throw new BadGatewayException(
        'Trợ lý chưa xử lý được tin nhắn. Vui lòng thử lại sau.',
      );
    }
    try {
      return await response.json();
    } catch {
      throw new BadGatewayException('Phản hồi của trợ lý không hợp lệ.');
    }
  }

  async chat(accountId: string, dto: AiChatDto): Promise<AiChatResponse> {
    const conversationId = dto.conversation_id ?? randomUUID();
    const result = (await this.request('/chat', 'POST', {
      message: dto.message,
      conversation_id: this.sessionKey(accountId, conversationId),
    })) as AiChatResponse | null;
    if (
      !result ||
      typeof result.message !== 'string' ||
      typeof result.status !== 'string' ||
      typeof result.finished !== 'boolean'
    ) {
      throw new BadGatewayException('Phản hồi của trợ lý không hợp lệ.');
    }
    let bookingRecommendation: BookingRecommendation | null = null;
    const triage = result.department_triage;
    if (
      (result.finished ||
        ['completed', 'question_limit_reached', 'ended'].includes(
          result.status,
        )) &&
      result.status !== 'emergency' &&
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

  async reset(accountId: string, conversationId: string) {
    await this.request(
      `/chat/${this.sessionKey(accountId, conversationId)}`,
      'DELETE',
    );
    return { conversation_id: conversationId, status: 'reset' };
  }
}
