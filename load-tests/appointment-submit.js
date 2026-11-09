import http from 'k6/http';
import { check } from 'k6';
import { baseUrl, jsonHeaders, loginPatient, requireWriteTestFlag, thresholds } from './common.js';

export const options = {
  scenarios: {
    appointment_submit: {
      executor: 'per-vu-iterations',
      vus: Number(__ENV.VUS || 1),
      iterations: Number(__ENV.ITERATIONS || 1),
      maxDuration: __ENV.MAX_DURATION || '1m',
    },
  },
  thresholds,
};

export default function () {
  requireWriteTestFlag();
  const patientId = __ENV.TEST_PATIENT_ID;
  const doctorId = __ENV.TEST_DOCTOR_ID;
  const appointmentDate = __ENV.TEST_APPOINTMENT_DATE;
  if (!patientId || !doctorId || !appointmentDate) {
    throw new Error('TEST_PATIENT_ID, TEST_DOCTOR_ID, and TEST_APPOINTMENT_DATE are required.');
  }

  const response = http.post(
    `${baseUrl}/appointments`,
    JSON.stringify({ patientId, doctorId, appointmentDate, notes: 'Load-test appointment; use an isolated test database.' }),
    { ...jsonHeaders(loginPatient()), tags: { name: 'POST /appointments' } },
  );
  check(response, { 'appointment event is accepted': (r) => r.status === 201 || r.status === 200 });
}
