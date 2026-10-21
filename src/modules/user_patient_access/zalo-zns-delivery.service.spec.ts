import { createHmac } from 'node:crypto';
import { ZaloZnsDeliveryService } from './zalo-zns-delivery.service';

describe('Patient OTP through Zalo ZNS', () => {
  const env = { ...process.env };
  const service = new ZaloZnsDeliveryService();
  const success = () =>
    ({
      ok: true,
      json: async () => ({
        error: 0,
        message: 'Success',
        data: { msg_id: 'accepted-message-id' },
      }),
    }) as Response;
  beforeEach(() => {
    process.env.ZALO_ZNS_ACCESS_TOKEN = 'oa-private-token';
    process.env.ZALO_ZNS_OTP_TEMPLATE_ID = '123456';
    process.env.ZALO_ZNS_OTP_PARAM = 'otp_code';
    process.env.PATIENT_IDENTITY_OTP_SECRET = 'a'.repeat(32);
    delete process.env.ZALO_ZNS_TEMPLATE_DATA;
  });
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });
  it.each([
    'ZALO_ZNS_ACCESS_TOKEN',
    'ZALO_ZNS_OTP_TEMPLATE_ID',
    'ZALO_ZNS_OTP_PARAM',
    'PATIENT_IDENTITY_OTP_SECRET',
  ])('requires %s without falling back to the SMS webhook', (key) => {
    delete process.env[key];
    process.env.PATIENT_SMS_WEBHOOK_URL = 'https://old-sms.example.test';
    process.env.PATIENT_SMS_WEBHOOK_SECRET = 'a'.repeat(32);
    expect(() => service.assertConfigured()).toThrow(
      'Chưa cấu hình đầy đủ Zalo ZNS để gửi OTP',
    );
  });
  it('requires a strong OTP hash secret and a numeric template ID', () => {
    process.env.PATIENT_IDENTITY_OTP_SECRET = 'short';
    expect(() => service.assertConfigured()).toThrow();
    process.env.PATIENT_IDENTITY_OTP_SECRET = 'a'.repeat(32);
    process.env.ZALO_ZNS_OTP_TEMPLATE_ID = 'not-a-template';
    expect(() => service.assertConfigured()).toThrow();
  });
  it('sends directly to the official ZNS phone API with the configured template parameter', async () => {
    process.env.ZALO_ZNS_TEMPLATE_DATA = JSON.stringify({
      clinic_name: 'Clinic',
    });
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(success());
    await service.send('0901234567', '012345', new Date(Date.now() + 300_000));
    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint).toBe('https://business.openapi.zalo.me/message/template');
    expect(options?.method).toBe('POST');
    expect(options?.redirect).toBe('error');
    expect(options?.headers).toEqual({
      'Content-Type': 'application/json',
      access_token: 'oa-private-token',
    });
    const body = JSON.parse(String(options?.body));
    expect(body).toEqual({
      phone: '84901234567',
      template_id: '123456',
      template_data: { clinic_name: 'Clinic', otp_code: '012345' },
      tracking_id: expect.any(String),
    });
    expect(body.tracking_id).toMatch(/^[a-f0-9-]{36}$/);
    expect(String(options?.body)).not.toContain('oa-private-token');
  });
  it.each(['+84 901 234 567', '84901234567', '(090) 123-4567'])(
    'normalizes the stored Vietnamese phone %s',
    async (phone) => {
      const fetchMock = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(success());
      await service.send(phone, '012345', new Date(Date.now() + 300_000));
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).phone).toBe(
        '84901234567',
      );
    },
  );
  it.each(['+12025550123', '0901234567extra', '0000000000'])(
    'rejects unsupported recipient %s without sending',
    async (phone) => {
      const fetchMock = jest.spyOn(globalThis, 'fetch');
      await expect(
        service.send(phone, '012345', new Date(Date.now() + 300_000)),
      ).rejects.toThrow('Dịch vụ Zalo ZNS tạm thời chưa khả dụng');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it.each([
    { error: -124, message: 'Invalid access token oa-private-token' },
    { error: -108, message: 'Recipient not on Zalo 0901234567' },
    { error: 0 },
    { error: '0', data: { msg_id: 'id' } },
  ])(
    'fails closed on application errors and malformed success responses',
    async (result) => {
      jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue({ ok: true, json: async () => result } as Response);
      await expect(
        service.send('0901234567', '012345', new Date(Date.now() + 300_000)),
      ).rejects.toThrow('Dịch vụ Zalo ZNS tạm thời chưa khả dụng');
    },
  );
  it('rejects HTTP errors without parsing provider details or retrying the message', async () => {
    const json = jest.fn();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: false, json } as unknown as Response);
    await expect(
      service.send('0901234567', '012345', new Date(Date.now() + 300_000)),
    ).rejects.toThrow('Dịch vụ Zalo ZNS tạm thời chưa khả dụng');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(json).not.toHaveBeenCalled();
  });
  it('does not propagate network or provider exceptions containing secrets', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('private OTP 012345 / oa-private-token'));
    await expect(
      service.send('0901234567', '012345', new Date(Date.now() + 300_000)),
    ).rejects.toThrow('Dịch vụ Zalo ZNS tạm thời chưa khả dụng');
  });
  it.each([
    'null',
    '[]',
    '{"otp_code":"static-override"}',
    '{"clinic_name":123}',
    'invalid-json',
  ])('rejects invalid template data %s', (templateData) => {
    process.env.ZALO_ZNS_TEMPLATE_DATA = templateData;
    expect(() => service.assertConfigured()).toThrow();
  });
  it('does not send an expired OTP', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    await expect(
      service.send('0901234567', '012345', new Date(Date.now() - 1000)),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('keeps OTP digests stable when the OA access token is renewed', () => {
    const before = service.digest('otp:challenge:account:012345');
    expect(before).toBe(
      createHmac('sha256', 'a'.repeat(32))
        .update('otp:challenge:account:012345')
        .digest('hex'),
    );
    process.env.ZALO_ZNS_ACCESS_TOKEN = 'renewed-oa-token';
    expect(service.digest('otp:challenge:account:012345')).toBe(before);
  });
});
