import { SpeedSmsDeliveryService } from './speedsms-delivery.service';

describe('SpeedSMS sender selection', () => {
  const originalEnv = { ...process.env };
  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it.each([4, 3, 5])('selects the sender for SMS type %s', async (smsType) => {
    process.env.SPEEDSMS_ACCESS_TOKEN = 'test-token';
    process.env.SPEEDSMS_OTP_SMS_TYPE = String(smsType);
    process.env.SPEEDSMS_OTP_SENDER = 'ConfiguredSender';
    process.env.SPEEDSMS_OTP_MESSAGE = 'Your OTP is {otp}';
    process.env.PATIENT_IDENTITY_OTP_SECRET = 's'.repeat(32);
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'success',
        code: '00',
        data: { tranId: 1, invalidPhone: [] },
      }),
    } as Response);

    await new SpeedSmsDeliveryService().send(
      '0901234567',
      '123456',
      new Date(Date.now() + 300000),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(body.sms_type).toBe(smsType);
    if (smsType === 4) expect(body).not.toHaveProperty('sender');
    else expect(body.sender).toBe('ConfiguredSender');
  });
});
