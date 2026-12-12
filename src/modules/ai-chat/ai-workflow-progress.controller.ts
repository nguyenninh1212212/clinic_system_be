import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { AiChatAsyncService } from './ai-chat-async.service';

const WORKFLOW_STAGES = new Set([
  'workflow', 'access', 'rag', 'ocr', 'context', 'generation', 'agents',
  'specialist', 'review', 'saving',
]);

@Controller('ai/assistant')
export class AiWorkflowProgressController {
  constructor(private readonly config: ConfigService, private readonly jobs: AiChatAsyncService) {}

  @Post('workflow-progress')
  async report(@Headers('x-workflow-progress-token') token: string | undefined,
               @Body() body: { job_id?: unknown; stage?: unknown; label?: unknown }) {
    const expected = this.config.get<string>('AI_SERVICE_SYNC_SECRET') || '';
    const supplied = token || '';
    const valid = expected.length > 0 && supplied.length === expected.length &&
      timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
    if (!valid) throw new UnauthorizedException();
    if (typeof body.job_id !== 'string' || body.job_id.length > 80 ||
        typeof body.stage !== 'string' || !WORKFLOW_STAGES.has(body.stage) ||
        typeof body.label !== 'string' || body.label.length < 1 || body.label.length > 120) {
      return { accepted: false };
    }
    await this.jobs.reportProgress(body.job_id, body.stage, body.label);
    return { accepted: true };
  }
}
