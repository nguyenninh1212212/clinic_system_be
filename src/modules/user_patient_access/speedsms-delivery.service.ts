import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';

const SPEEDSMS_SEND_URL = 'https://api.speedsms.vn/index.php/sms/send';
const OTP_TOKEN = '{otp}';

@Injectable()
export class SpeedSmsDeliveryService {
  private readonly logger = new Logger(SpeedSmsDeliveryService.name);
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
        throw new Error('Invalid OTP or expiration time');

      const payload = {
        to: [this.normalizePhone(phone)],
        content: message.replaceAll(OTP_TOKEN, otp),
        sms_type: smsType,
        ...(sender && smsType !== 4 ? { sender } : {}),
      };
      this.logger.log(
        `SpeedSMS send payload: ${JSON.stringify({
          ...payload,
          to: payload.to.map((recipient) =>
            recipient.replace(/\d(?=\d{4})/g, '*'),
          ),
          content: payload.content.replaceAll(otp, '[OTP]'),
        })}`,
      );

      const response = await fetch(SPEEDSMS_SEND_URL, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          Authorization: `Basic ${Buffer.from(`${accessToken}:x`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(`SpeedSMS HTTP ${response.status}`);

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
      ) {
        // Inspect selected diagnostic fields without logging the full response.
        const redact = (value: unknown): string => {
          if (typeof value !== 'string' && typeof value !== 'number')
            return 'missing';
          let text = String(value);
          for (const secret of [
            accessToken,
            Buffer.from(`${accessToken}:x`).toString('base64'),
            message.replaceAll(OTP_TOKEN, otp),
            otp,
            phone,
            this.normalizePhone(phone),
          ]) {
            if (secret) text = text.replaceAll(secret, '[redacted]');
          }
          return text
            .replace(/\d{6,}/g, '[redacted]')
            .replace(/[\r\n\x00-\x1f\x7f]/g, ' ')
            .slice(0, 300);
        };
        const fields =
          result && typeof result === 'object'
            ? (result as Record<string, unknown>)
            : {};
        const code =
          result && typeof result === 'object' && 'code' in result
            ? String(result.code)
            : '';
        const safeCode = /^[a-zA-Z0-9_-]{1,16}$/.test(code) ? code : 'unknown';
        const invalidRecipients =
          result &&
          typeof result === 'object' &&
          'data' in result &&
          result.data &&
          typeof result.data === 'object' &&
          'invalidPhone' in result.data &&
          Array.isArray(result.data.invalidPhone)
            ? result.data.invalidPhone.length
            : 0;
        throw new Error(
          `SpeedSMS rejected response: ${JSON.stringify({
            httpStatus: response.status,
            code: safeCode,
            status: redact(fields.status),
            message: redact(fields.message),
            responseType: Array.isArray(result) ? 'array' : typeof result,
            hasData: Boolean(fields.data),
            invalidRecipients,
            smsType,
          })}`,
        );
      }
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : 'Unknown failure';
      this.logger.error(`SpeedSMS send failed: ${reason}`);
      throw new ServiceUnavailableException(
        'Dịch vụ SpeedSMS tạm thời chưa khả dụng',
      );
    }
  }
}
