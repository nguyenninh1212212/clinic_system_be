import { Injectable, Logger, NotFoundException, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../../core/cache/redis-cache.service';
import { RABBITMQ_QUEUES } from '../../core/rabbitmq/rabbitmq.constants';
import { RabbitMQService } from '../../core/rabbitmq/rabbitmq.service';
import { AccountType } from '../../core/identity/account-type';
import { WebSocketService } from '../../gateway/websocket/websocket.service';
import { AiChatDto, AiChatResponse } from './ai-chat.dto';
import { AiChatService } from './ai-chat.service';

const JOB_TTL_SECONDS = 900;
type AiPrincipal = { email?: string; fullName: string; role: string; accountType: string; authVersion: number; staffCategory?: string };
type JobPayload = { jobId: string; accountId: string; authorization: string; principal: AiPrincipal; dto: AiChatDto; allowBookingRecommendation: boolean; useRag: boolean; documentIds: string[] };
type JobState = { jobId: string; accountId: string; status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'; createdAt: string; error?: string; progress?: { stage: string; label: string } };

@Injectable()
export class AiChatAsyncService implements OnModuleInit {
  private readonly logger = new Logger(AiChatAsyncService.name);
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(
    private readonly rabbit: RabbitMQService,
    private readonly redis: RedisService,
    private readonly chat: AiChatService,
    private readonly sockets: WebSocketService,
  ) {}

  onModuleInit() {
    void this.rabbit.consumeQueue(RABBITMQ_QUEUES.AI_CHAT, (data) => this.processMessage(data))
      .catch((error: unknown) => this.logger.error('AI chat queue consumer could not start', error));
  }

  async submit(accountId: string, dto: AiChatDto, authorization: string, principal: AiPrincipal, allowBookingRecommendation: boolean, useRag: boolean, documentIds: string[]) {
    if (!this.rabbit.connected) throw new ServiceUnavailableException('AI chat queue is unavailable');
    const jobId = randomUUID();
    const payloadKey = this.payloadKey(jobId);
    const state: JobState = { jobId, accountId, status: 'queued', createdAt: new Date().toISOString() };
    const payload: JobPayload = { jobId, accountId, authorization, principal, dto, allowBookingRecommendation, useRag, documentIds };
    try {
      await this.redis.setStrict(payloadKey, JSON.stringify(payload), JOB_TTL_SECONDS);
      await this.redis.setStrict(this.stateKey(jobId), JSON.stringify(state), JOB_TTL_SECONDS);
      await this.rabbit.publishQueue(RABBITMQ_QUEUES.AI_CHAT, { jobId });
    } catch (error) {
      await this.redis.del(payloadKey, this.stateKey(jobId));
      throw new ServiceUnavailableException('Could not queue the AI chat request', { cause: error });
    }
    await this.sockets.emitToAccount(principal.accountType as AccountType, accountId, 'ai-chat:job', {
      job_id: jobId, status: 'queued',
    });
    return { job_id: jobId, status: state.status };
  }

  async getStatus(accountId: string, jobId: string) {
    const serialized = await this.redis.getStrict(this.stateKey(jobId));
    if (!serialized) throw new NotFoundException('AI chat job was not found or has expired');
    const state = JSON.parse(serialized) as JobState;
    if (state.accountId !== accountId) throw new NotFoundException('AI chat job was not found');
    const result = state.status === 'completed'
      ? await this.redis.get(this.resultKey(jobId)).then((value) => value ? JSON.parse(value) as AiChatResponse : null)
      : null;
    return { job_id: state.jobId, status: state.status, result, error: state.error, progress: state.progress ?? null };
  }

  async cancel(accountId: string, jobId: string) {
    const serialized = await this.redis.getStrict(this.stateKey(jobId));
    if (!serialized) throw new NotFoundException('AI chat job was not found or has expired');
    const state = JSON.parse(serialized) as JobState;
    if (state.accountId !== accountId) throw new NotFoundException('AI chat job was not found');
    if (state.status === 'queued' || state.status === 'processing') {
      const cancelled: JobState = { ...state, status: 'cancelled', error: 'Yêu cầu đã được dừng.' };
      await this.redis.setStrict(this.stateKey(jobId), JSON.stringify(cancelled), JOB_TTL_SECONDS);
      this.activeControllers.get(jobId)?.abort();
      await this.redis.del(this.payloadKey(jobId));
      return { job_id: jobId, status: 'cancelled' as const };
    }
    return { job_id: jobId, status: state.status };
  }

  async reportProgress(jobId: string, stage: string, label: string) {
    const [serialized, payloadRaw] = await Promise.all([
      this.redis.getStrict(this.stateKey(jobId)),
      this.redis.getStrict(this.payloadKey(jobId)),
    ]);
    if (!serialized || !payloadRaw) return;
    const state = JSON.parse(serialized) as JobState;
    if (state.status !== 'processing') return;
    const payload = JSON.parse(payloadRaw) as JobPayload;
    state.progress = { stage, label };
    await this.redis.setStrict(this.stateKey(jobId), JSON.stringify(state), JOB_TTL_SECONDS);
    await this.sockets.emitToAccount(payload.principal.accountType as AccountType, payload.accountId,
      'ai-chat:progress', { job_id: jobId, stage, label });
  }

  private async processMessage(data: unknown) {
    const jobId = (data as { jobId?: unknown })?.jobId;
    if (typeof jobId !== 'string') throw new Error('Malformed AI chat queue message');
    const serialized = await this.redis.getStrict(this.payloadKey(jobId));
    if (!serialized) return;
    const payload = JSON.parse(serialized) as JobPayload;
    const controller = new AbortController();
    this.activeControllers.set(jobId, controller);
    await this.updateState(payload, 'processing');
    let checkingCancellation = false;
    const cancellationMonitor = setInterval(() => {
      if (checkingCancellation) return;
      checkingCancellation = true;
      void this.redis.getStrict(this.stateKey(jobId)).then((raw) => {
        if (raw && (JSON.parse(raw) as JobState).status === 'cancelled') controller.abort();
      }).catch(() => undefined).finally(() => { checkingCancellation = false; });
    }, 1000);
    cancellationMonitor.unref();
    try {
      const result = await this.chat.chat(payload.accountId, payload.dto, payload.authorization, payload.principal,
        payload.allowBookingRecommendation, payload.useRag, payload.documentIds, controller.signal,
        async (stage, label) => {
          await this.sockets.emitToAccount(payload.principal.accountType as AccountType, payload.accountId,
            'ai-chat:progress', { job_id: jobId, stage, label });
        }, jobId);
      const current = await this.redis.getStrict(this.stateKey(jobId));
      if (controller.signal.aborted || (current && (JSON.parse(current) as JobState).status === 'cancelled')) return;
      await this.redis.setStrict(this.resultKey(jobId), JSON.stringify(result), JOB_TTL_SECONDS);
      await this.updateState(payload, 'completed');
      await this.sockets.emitToAccount(payload.principal.accountType as AccountType, payload.accountId, 'ai-chat:job', {
        job_id: jobId, status: 'completed', result,
      });
    } catch (error) {
      const state = await this.updateState(payload, 'failed', 'Không xử lý được yêu cầu AI. Vui lòng thử lại.');
      this.logger.error(`AI chat job ${jobId} failed (${error instanceof Error ? error.name : 'UnknownError'})`);
      await this.sockets.emitToAccount(payload.principal.accountType as AccountType, payload.accountId, 'ai-chat:job', {
        job_id: jobId, status: state.status, error: state.error,
      });
    } finally {
      clearInterval(cancellationMonitor);
      this.activeControllers.delete(jobId);
      await this.redis.del(this.payloadKey(jobId));
    }
  }

  private async updateState(payload: JobPayload, status: JobState['status'], error?: string) {
    const current = await this.redis.getStrict(this.stateKey(payload.jobId));
    if (status !== 'cancelled' && current && (JSON.parse(current) as JobState).status === 'cancelled') {
      return JSON.parse(current) as JobState;
    }
    const previous = current ? JSON.parse(current) as JobState : undefined;
    const state: JobState = { jobId: payload.jobId, accountId: payload.accountId, status,
      createdAt: previous?.createdAt ?? new Date().toISOString(), ...(previous?.progress ? { progress: previous.progress } : {}), ...(error ? { error } : {}) };
    await this.redis.setStrict(this.stateKey(payload.jobId), JSON.stringify(state), JOB_TTL_SECONDS);
    if (status === 'processing') {
      await this.sockets.emitToAccount(payload.principal.accountType as AccountType, payload.accountId, 'ai-chat:job', {
        job_id: payload.jobId, status,
      });
    }
    return state;
  }

  private payloadKey(jobId: string) { return `ai-chat:job:${jobId}:payload`; }
  private stateKey(jobId: string) { return `ai-chat:job:${jobId}:state`; }
  private resultKey(jobId: string) { return `ai-chat:job:${jobId}:result`; }
}
