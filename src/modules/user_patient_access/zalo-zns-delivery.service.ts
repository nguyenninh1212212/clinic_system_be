import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';

const ZNS_SEND_URL = 'https://business.openapi.zalo.me/message/template';
const PARAMETER_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/** ZNS phone delivery (now ZBS Template Message). OA credentials never leave the backend. */
@Injectable()
export class ZaloZnsDeliveryService {
  private config() {
    const accessToken = process.env.ZALO_ZNS_ACCESS_TOKEN?.trim();
    const templateId = process.env.ZALO_ZNS_OTP_TEMPLATE_ID?.trim();
    const otpParameter = process.env.ZALO_ZNS_OTP_PARAM?.trim();
    const digestSecret = process.env.PATIENT_IDENTITY_OTP_SECRET;
    try {
      if (
        !accessToken ||
        !templateId ||
        !/^\d+$/.test(templateId) ||
        !otpParameter ||
        !PARAMETER_NAME.test(otpParameter) ||
        !digestSecret ||
        digestSecret.length < 32
      )
        throw new Error();
      const parsed: unknown = JSON.parse(
        process.env.ZALO_ZNS_TEMPLATE_DATA || '{}',
      );
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error();
      const entries = Object.entries(parsed);
      if (
        entries.some(
          ([key, value]) =>
            !PARAMETER_NAME.test(key) ||
            typeof value !== 'string' ||
            key === otpParameter,
        )
      )
        throw new Error();
      return {
        accessToken,
        templateId,
        otpParameter,
        digestSecret,
        templateData: Object.fromEntries(entries) as Record<string, string>,
      };
    } catch {
      throw new ServiceUnavailableException(
        'Chưa cấu hình đầy đủ Zalo ZNS để gửi OTP',
      );
    }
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
    const { accessToken, templateId, otpParameter, templateData } =
      this.config();
    try {
      if (
        !/^\d{6}$/.test(otp) ||
        !Number.isFinite(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now()
      )
        throw new Error();
      const response = await fetch(ZNS_SEND_URL, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'Content-Type': 'application/json',
          access_token: accessToken,
        },
        body: JSON.stringify({
          phone: this.normalizePhone(phone),
          template_id: templateId,
          template_data: { ...templateData, [otpParameter]: otp },
          tracking_id: randomUUID(),
        }),
      });
      if (!response.ok) throw new Error();
      // Zalo can return HTTP 200 with a non-zero application error.
      const result: unknown = await response.json();
      if (
        !result ||
        typeof result !== 'object' ||
        !('error' in result) ||
        result.error !== 0 ||
        !('data' in result) ||
        !result.data ||
        typeof result.data !== 'object' ||
        !('msg_id' in result.data) ||
        typeof result.data.msg_id !== 'string' ||
        !result.data.msg_id
      )
        throw new Error();
    } catch {
      // Provider responses may contain recipient/OTP details or access tokens; never log them.
      throw new ServiceUnavailableException(
        'Dịch vụ Zalo ZNS tạm thời chưa khả dụng',
      );
    }
  }
}
