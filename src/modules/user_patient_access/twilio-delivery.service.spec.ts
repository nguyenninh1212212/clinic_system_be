import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { TwilioDeliveryService } from './twilio-delivery.service';

describe('Twilio Verify', () => {
  const originalEnv = { ...process.env };
  const sid = 'VE' + 'b'.repeat(32);
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    process.env.TWILIO_ACCOUNT_SID = 'AC' + 'a'.repeat(32);
    process.env.TWILIO_AUTH_TOKEN = 'test-token';
    process.env.TWILIO_VERIFY_SERVICE_SID = 'VA' + 'c'.repeat(32);
    process.env.PATIENT_IDENTITY_OTP_SECRET = 's'.repeat(32);
    fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ sid, status: 'pending' }),
    } as Response);
  });
  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });
  const send = (phone = '0901234567') =>
    new TwilioDeliveryService().send(phone, new Date(Date.now() + 300000));

  it.each(['0901234567', '84901234567', '+84 901 234 567'])(
    'starts SMS verification for %s',
    async (phone) => {
      await expect(send(phone)).resolves.toBe(sid);
      const [url, request] = fetchMock.mock.calls[0];
      expect(url).toBe(
        `https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SERVICE_SID}/Verifications`,
      );
      expect(request.headers.Authorization).toBe(
        `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:test-token`).toString('base64')}`,
      );
      const body = new URLSearchParams(request.body);
      expect(body.get('To')).toBe('+84901234567');
      expect(body.get('Channel')).toBe('sms');
      expect(body.has('Body')).toBe(false);
      expect(body.has('CustomCode')).toBe(false);
    },
  );
  it('checks the code against the saved verification SID', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ sid, status: 'approved' }),
    });
    await expect(
      new TwilioDeliveryService().check(sid, '123456'),
    ).resolves.toBe(true);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toContain('/VerificationCheck');
    expect(new URLSearchParams(request.body).get('VerificationSid')).toBe(sid);
    expect(new URLSearchParams(request.body).get('Code')).toBe('123456');
  });
  it.each(['pending', 'expired', 'canceled'])(
    'rejects status %s',
    async (status) => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ sid, status }),
      });
      await expect(
        new TwilioDeliveryService().check(sid, '123456'),
      ).resolves.toBe(false);
    },
  );
  it('rejects approval for a different verification', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ sid: 'VE' + 'd'.repeat(32), status: 'approved' }),
    });
    await expect(
      new TwilioDeliveryService().check(sid, '123456'),
    ).resolves.toBe(false);
  });
  it('treats expired or consumed verifications as invalid', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    await expect(
      new TwilioDeliveryService().check(sid, '123456'),
    ).resolves.toBe(false);
  });
  it.each(['', 'SM' + 'b'.repeat(32)])(
    'rejects invalid stored SID',
    async (value) => {
      await expect(
        new TwilioDeliveryService().check(value, '123456'),
      ).resolves.toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it('rejects malformed code locally', async () => {
    await expect(
      new TwilioDeliveryService().check(sid, 'invalid'),
    ).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('requires a VA service SID', async () => {
    process.env.TWILIO_VERIFY_SERVICE_SID = 'MG' + 'c'.repeat(32);
    await expect(send()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([
    { ok: false, status: 401 },
    { ok: false, status: 429 },
    { ok: true, json: async () => ({}) },
    { ok: true, json: async () => ({ sid, status: 'canceled' }) },
  ])('handles rejected start requests', async (response) => {
    fetchMock.mockResolvedValue(response);
    await expect(send()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('handles network failures', async () => {
    fetchMock.mockRejectedValue(new Error('network error'));
    await expect(send()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('requires a service SID before calling Twilio', async () => {
    delete process.env.TWILIO_VERIFY_SERVICE_SID;
    await expect(send()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('logs HTTP status and provider code without sensitive response fields', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        code: 20003,
        message: 'test-token +84901234567 123456',
      }),
    });
    await expect(send()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(log).toHaveBeenCalledWith(
      'Twilio Verify request failed: HTTP 401, Twilio code 20003',
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('test-token');
    expect(JSON.stringify(log.mock.calls)).not.toContain('+84901234567');
    expect(JSON.stringify(log.mock.calls)).not.toContain('123456');
  });
});
