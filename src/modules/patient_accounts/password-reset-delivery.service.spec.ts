import { createHmac } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { PasswordResetDeliveryService } from './password-reset-delivery.service';

describe('Patient password reset delivery', () => {
  const original = { ...process.env };
  const service = new PasswordResetDeliveryService();
  afterEach(() => {
    process.env = { ...original };
    jest.restoreAllMocks();
  });
  it('fails closed when no email service has been configured', () => {
    delete process.env.PATIENT_EMAIL_WEBHOOK_URL;
    expect(() => service.assertConfigured()).toThrow(
      ServiceUnavailableException,
    );
  });
  it('sends a signed HTTPS webhook and keeps the token in the URL fragment', async () => {
    process.env.PATIENT_EMAIL_WEBHOOK_URL = 'https://mail.example.test/reset';
    process.env.PATIENT_EMAIL_WEBHOOK_SECRET = 'a'.repeat(32);
    process.env.PATIENT_PASSWORD_RESET_URL =
      'https://patient.example.test/reset';
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true } as Response);
    await service.send('patient@example.test', 'one-use-token');
    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint).toBe('https://mail.example.test/reset');
    const body = String(options?.body);
    const headers = options?.headers as Record<string, string>;
    expect(headers['X-Clinic-Signature']).toBe(
      createHmac('sha256', 'a'.repeat(32))
        .update(`${headers['X-Clinic-Timestamp']}.${body}`)
        .digest('hex'),
    );
    expect(JSON.parse(body)).toEqual({
      type: 'PATIENT_PASSWORD_RESET',
      to: 'patient@example.test',
      resetUrl: 'https://patient.example.test/reset#token=one-use-token',
    });
    expect(options?.redirect).toBe('error');
  });
  it('rejects provider failures without exposing the reset token', async () => {
    process.env.PATIENT_EMAIL_WEBHOOK_URL = 'https://mail.example.test/reset';
    process.env.PATIENT_EMAIL_WEBHOOK_SECRET = 'a'.repeat(32);
    process.env.PATIENT_PASSWORD_RESET_URL =
      'https://patient.example.test/reset';
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('one-use-token'));
    await expect(
      service.send('patient@example.test', 'one-use-token'),
    ).rejects.toThrow('Dịch vụ email tạm thời chưa khả dụng');
  });
});
