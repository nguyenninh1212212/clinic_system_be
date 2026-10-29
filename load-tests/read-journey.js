import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { baseUrl, jsonHeaders, loginPatient, thresholds } from './common.js';

export const options = {
  scenarios: {
    read_journey: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: __ENV.RAMP_UP || '30s', target: Number(__ENV.VUS || 10) },
        { duration: __ENV.HOLD || '1m', target: Number(__ENV.VUS || 10) },
        { duration: __ENV.RAMP_DOWN || '15s', target: 0 },
      ],
    },
  },
  thresholds,
};

export default function () {
  const token = loginPatient();
  const params = jsonHeaders(token);

  group('authenticated read journey', () => {
    const me = http.get(`${baseUrl}/auth/patients/me`, { ...params, tags: { name: 'GET /auth/patients/me' } });
    check(me, { 'profile request succeeds': (r) => r.status === 200 });

    const appointments = http.get(`${baseUrl}/appointments/my-bookings?page=1&limit=10`, { ...params, tags: { name: 'GET /appointments/my-bookings' } });
    check(appointments, { 'appointment list succeeds': (r) => r.status === 200 });

    const notifications = http.get(`${baseUrl}/notifications?page=1&limit=10`, { ...params, tags: { name: 'GET /notifications' } });
    check(notifications, { 'notification list succeeds': (r) => r.status === 200 });
  });
  sleep(Number(__ENV.THINK_TIME_SECONDS || 1));
}
