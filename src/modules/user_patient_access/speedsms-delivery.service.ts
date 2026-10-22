import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'node:crypto';

const SPEEDSMS_SEND_URL = 'https://api.speedsms.vn/index.php/sms/send';
const OTP_TOKEN = '{otp}';

@Injectable()
export class SpeedSmsDeliveryService {
  private config() {
    const accessToken = process.env.SPEEDSMS_ACCESS_TOKEN?.trim();
    const smsType = Number(process.env.SPEEDSMS_OTP_SMS_TYPE || '4');
    const sender = process.env.SPEEDSMS_OTP_SENDER?.trim();
    const message = process.env.SPEEDSMS_OTP_MESSAGE?.trim();
    const digestSecret = process.env.PATIENT_IDENTITY_OTP_SECRET;
    if (
      !accessToken ||
      !Number.isInteger(smsType) ||
      ![2, 3, 4, 5, 6].includes(smsType) ||
      !message ||
      !message.includes(OTP_TOKEN) ||
      !digestSecret ||
      digestSecret.length < 32 ||
      ((smsType === 3 || smsType === 5) && !sender)
    )
      throw new ServiceUnavailableException(
        'Chưa cấu hình đầy đủ SpeedSMS để gửi OTP',
      );
    return { accessToken, smsType, sender, message, digestSecret };
  }

  assertConfigured() {
    this.config();
  }

  digest(value: string): string {
    return createHmac('sha256', this.config().digestSecret)
      .update(value)
      .digest('hex');
  }

  private normalizePhone(phone: string): string {
    const compact = phone.trim().replace(/[\s().-]/g, '');
    const normalized = compact.startsWith('+84')
      ? compact.slice(1)
      : compact.startsWith('0')
        ? `84${compact.slice(1)}`
        : compact;
    if (!/^84[35789]\d{8}$/.test(normalized))
      throw new Error('Unsupported recipient phone format');
    return normalized;
  }

  async send(phone: string, otp: string, expiresAt: Date): Promise<void> {
    const { accessToken, smsType, sender, message } = this.config();
    try {
      if (
        !/^\d{6}$/.test(otp) ||
        !Number.isFinite(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now()
      )
        throw new Error();

      const response = await fetch(SPEEDSMS_SEND_URL, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          Authorization: `Basic ${Buffer.from(`${accessToken}:x`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: [this.normalizePhone(phone)],
          content: message.replaceAll(OTP_TOKEN, otp),
          sms_type: smsType,
          ...(sender ? { sender } : {}),
        }),
      });
      if (!response.ok) throw new Error();

      const result: unknown = await response.json();
      if (
        !result ||
        typeof result !== 'object' ||
        !('status' in result) ||
        result.status !== 'success' ||
        !('code' in result) ||
        result.code !== '00' ||
        !('data' in result) ||
        !result.data ||
        typeof result.data !== 'object' ||
        !('tranId' in result.data) ||
        (typeof result.data.tranId !== 'string' &&
          typeof result.data.tranId !== 'number') ||
        ('invalidPhone' in result.data &&
          (!Array.isArray(result.data.invalidPhone) ||
            result.data.invalidPhone.length > 0))
      )
        throw new Error();
    } catch {
      // Do not log provider payloads: they may contain recipients or OTP content.
      throw new ServiceUnavailableException(
        'Dịch vụ SpeedSMS tạm thời chưa khả dụng',
      );
    }
  }
}
