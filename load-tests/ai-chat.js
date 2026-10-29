import http from 'k6/http';
import { check, sleep } from 'k6';
import { baseUrl, jsonHeaders, loginPatient, thresholds } from './common.js';

export const options = {
  scenarios: {
    ai_chat: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 2),
      duration: __ENV.DURATION || '30s',
    },
  },
  thresholds: {
    ...thresholds,
    'http_req_duration{name:POST /ai/chat}': ['p(95)<65000'],
  },
};

export default function () {
  const token = loginPatient();
  const response = http.post(
    `${baseUrl}/ai/chat`,
    JSON.stringify({ message: __ENV.AI_TEST_MESSAGE || 'Tôi bị đau đầu nhẹ từ sáng nay.' }),
    { ...jsonHeaders(token), tags: { name: 'POST /ai/chat' } },
  );
  check(response, {
    'AI chat returns success': (r) => r.status === 201 || r.status === 200,
    'AI chat response has a message': (r) => Boolean(r.json('message')),
  });
  sleep(Number(__ENV.THINK_TIME_SECONDS || 2));
}
