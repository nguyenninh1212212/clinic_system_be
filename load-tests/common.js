import http from 'k6/http';
import { check, fail } from 'k6';
import { __VU } from 'k6/execution';

export const baseUrl = (__ENV.BASE_URL || 'http://127.0.0.1:8000/api/v1').replace(/\/$/, '');

export const thresholds = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<800', 'p(99)<1500'],
};

export function jsonHeaders(token) {
  return {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
}

export function loginPatient() {
  let accounts;
  try {
    accounts = JSON.parse(__ENV.PATIENT_CREDENTIALS_JSON || '[]');
  } catch {
    fail('PATIENT_CREDENTIALS_JSON must be valid JSON.');
  }
  if (!Array.isArray(accounts) || accounts.length === 0) {
    fail('PATIENT_CREDENTIALS_JSON must contain dedicated test accounts.');
  }
  const account = accounts[(__VU - 1) % accounts.length];
  if (!account?.identifier || !account?.password) {
    fail('Each test account requires identifier and password.');
  }

  const response = http.post(
    `${baseUrl}/auth/patients/login`,
    JSON.stringify({ identifier: account.identifier, password: account.password }),
    { ...jsonHeaders(), tags: { name: 'POST /auth/patients/login' } },
  );
  const valid = check(response, {
    'patient login returns 200': (r) => r.status === 200,
    'patient login returns an access token': (r) => Boolean(r.json('accessToken')),
  });
  if (!valid) fail(`Patient login failed with HTTP ${response.status}`);
  return response.json('accessToken');
}

export function requireWriteTestFlag() {
  if (__ENV.ALLOW_WRITE_TESTS !== 'true') {
    fail('This script creates appointments. Set ALLOW_WRITE_TESTS=true only against an isolated test environment.');
  }
}
