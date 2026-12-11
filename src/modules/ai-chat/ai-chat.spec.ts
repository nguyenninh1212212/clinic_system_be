// Repositories are supplied by mocks; avoid loading the TypeORM adapter in isolated tests.
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

import type { Server } from 'node:http';
import type { AiChatResponse } from './ai-chat.dto';
import { Test } from '@nestjs/testing';
import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AiChatController } from './ai-chat.controller';
import { AiChatRecommendationsService } from './ai-chat-recommendations.service';
import { AiChatService } from './ai-chat.service';
import { PatientJwtGuard } from '../../core/guards/jwt.guard';
import { AccountType } from '../../core/identity/account-type';

describe('Patient AI chat API', () => {
  let app: INestApplication;
  let upstream: jest.Mock<ReturnType<typeof fetch>, Parameters<typeof fetch>>;
  let chatResponses: Array<() => Promise<Response>>;
  const suggest = jest.fn();
  const originalFetch = global.fetch;
  const conversationId = 'b47d81d1-a270-4c7f-bc4c-b1c3c505b29b';
  const aiReply = {
    data: {
      conversation_id: 'private-ai-session',
      answer: 'Đã ghi nhận triệu chứng.',
      triage: {
        urgency: 'routine', symptoms: ['headache'], reason: 'Reported symptom',
        recommended_action: 'Schedule a clinic visit', suggested_department: 'Thần kinh',
        triage_source: 'rule', intent: 'symptoms',
      },
    },
    metadata: { llm_used: false },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AiChatController],
      providers: [
        AiChatService,
        { provide: AiChatRecommendationsService, useValue: { suggest, listNames: async () => ['Thần kinh'] } },
        { provide: ConfigService, useValue: { get: (key: string) => key === 'AI_SERVICE_SYNC_SECRET' ? 'test-secret' : key === 'AI_SERVICE_URL' ? 'http://127.0.0.1:8002/api/v1' : undefined } },
      ],
    })
      .overrideGuard(PatientJwtGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest<{
            headers: Record<string, string>;
            user?: { id: string; accountType: AccountType };
          }>();
          const id = req.headers['x-test-user'];
          if (!id) throw new UnauthorizedException();
          req.user = {
            id,
            accountType:
              id === 'staff' ? AccountType.STAFF : AccountType.PATIENT,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    await app.listen(0, '127.0.0.1');
  });
  beforeEach(() => {
    chatResponses = [];
    suggest.mockReset().mockResolvedValue({
      status: 'suggested',
      specialty: { id: 1, name: 'Thần kinh', iconUrl: null },
      doctors: [],
      message: 'Chọn bác sĩ để đặt lịch.',
    });
    upstream = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockImplementation((input) => String(input).includes('/internal/users/')
        ? Promise.resolve(Response.json({ success: true }))
        : (chatResponses.shift()?.() ?? Promise.resolve(Response.json(aiReply))));
    global.fetch = upstream;
  });
  afterAll(async () => {
    global.fetch = originalFetch;
    await app.close();
  });

  it('requires authentication and a patient account', async () => {
    await request(app.getHttpServer() as Server)
      .post('/api/v1/ai/chat')
      .send({ message: 'đau đầu' })
      .expect(401);
    await request(app.getHttpServer() as Server)
      .post('/api/v1/ai/chat')
      .set('x-test-user', 'staff')
      .send({ message: 'đau đầu' })
      .expect(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    { message: '  ' },
    { message: 'x'.repeat(2001) },
    { message: 'đau đầu', conversation_id: '../other' },
    { message: 'đau đầu', patientId: 'another' },
  ])('rejects invalid input: %j', async (body) => {
    await request(app.getHttpServer() as Server)
      .post('/api/v1/ai/chat')
      .set('x-test-user', 'patient-a')
      .send(body)
      .expect(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('keeps sessions per patient and isolates another patient', async () => {
    const send = (user: string) =>
      request(app.getHttpServer() as Server)
        .post('/api/v1/ai/chat')
        .set('x-test-user', user)
        .send({ message: ' đau đầu ', conversation_id: conversationId });
    const first = await send('patient-a').expect(200);
    await send('patient-a').expect(200);
    await send('patient-b').expect(200);
    const bodies = upstream.mock.calls.filter((call) => String(call[0]).endsWith('/chat')).map(
      (call) =>
        JSON.parse(call[1]?.body as string) as {
          message: string;
          conversation_id: string;
        },
    );
    const firstBody = first.body as { data: AiChatResponse };
    expect(bodies[0].message).toBe('đau đầu');
    expect(bodies[0].conversation_id).toBe(bodies[1].conversation_id);
    expect(bodies[0].conversation_id).not.toBe(bodies[2].conversation_id);
    expect(firstBody.data.conversation_id).toBe(conversationId);
    expect(firstBody.data.department_triage?.suggested_department).toBe(
      'Thần kinh',
    );
    expect(JSON.stringify(first.body)).not.toContain('private-ai-session');
    await request(app.getHttpServer() as Server)
      .delete(`/api/v1/ai/chat/${conversationId}`)
      .set('x-test-user', 'patient-a')
      .expect(200);
    expect(upstream.mock.calls.find((call) => call[1]?.method === 'DELETE')?.[0]).toBe(
      `http://127.0.0.1:8002/api/v1/conversations/${bodies[0].conversation_id}`,
    );
    expect(upstream.mock.calls.find((call) => call[1]?.method === 'DELETE')?.[1]?.method).toBe('DELETE');
  });

  it('generates a public ID for a new conversation', async () => {
    const result = await request(app.getHttpServer() as Server)
      .post('/api/v1/ai/chat')
      .set('x-test-user', 'patient-a')
      .send({ message: 'đau đầu' })
      .expect(200);
    expect(
      (result.body as { data: AiChatResponse }).data.conversation_id,
    ).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('adds recommendations only when triage is ready, never during symptom collection or emergencies', async () => {
    const send = () =>
      request(app.getHttpServer() as Server)
        .post('/api/v1/ai/chat')
        .set('x-test-user', 'patient-a')
        .send({ message: 'đau đầu' });
    const final = await send().expect(200);
    expect(suggest).toHaveBeenCalledWith('Thần kinh');
    expect(
      (final.body as { data: AiChatResponse }).data.booking_recommendation
        ?.status,
    ).toBe('suggested');
    suggest.mockClear();
    for (const reply of [
      { ...aiReply, data: { ...aiReply.data, triage: { ...aiReply.data.triage, intent: 'other' } } },
      { ...aiReply, data: { ...aiReply.data, triage: { ...aiReply.data.triage, urgency: 'emergency' } } },
      { ...aiReply, data: { ...aiReply.data, triage: { ...aiReply.data.triage, suggested_department: null } } },
      { ...aiReply, data: { ...aiReply.data, triage: null } },
    ]) {
      chatResponses.push(() => Promise.resolve(Response.json(reply)));
      const result = await send().expect(200);
      expect(
        (result.body as { data: AiChatResponse }).data.booking_recommendation,
      ).toBeNull();
    }
    expect(suggest).not.toHaveBeenCalled();
  });

  it('preserves the final chat result when doctor lookup fails', async () => {
    suggest.mockRejectedValueOnce(new Error('database unavailable'));
    const result = await request(app.getHttpServer() as Server)
      .post('/api/v1/ai/chat')
      .set('x-test-user', 'patient-a')
      .send({ message: 'đau đầu' })
      .expect(200);
    const body = result.body as { data: AiChatResponse };
    expect(body.data.message).toBe(aiReply.data.answer);
    expect(body.data.booking_recommendation?.status).toBe('unavailable');
    expect(body.data.booking_recommendation?.doctors).toEqual([]);
  });

  it('handles offline, overloaded, malformed and timed-out upstreams', async () => {
    const send = () =>
      request(app.getHttpServer() as Server)
        .post('/api/v1/ai/chat')
        .set('x-test-user', 'patient-a')
        .send({ message: 'đau đầu' });
    chatResponses.push(() => Promise.reject(new Error('internal-url')));
    const offline = await send().expect(503);
    expect(JSON.stringify(offline.body)).not.toContain('internal-url');
    chatResponses.push(() => Promise.resolve(new Response(null, { status: 503 })));
    await send().expect(503);
    chatResponses.push(() => Promise.resolve(new Response(null, { status: 500 })));
    await send().expect(502);
    chatResponses.push(() => Promise.resolve(Response.json({})));
    await send().expect(502);
    chatResponses.push(() => Promise.reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
    await send().expect(504);
  });
});
