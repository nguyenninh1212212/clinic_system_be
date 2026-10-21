import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'node:crypto';

@Injectable()
export class PasswordResetDeliveryService {
  private config() {
    const endpoint = process.env.PATIENT_EMAIL_WEBHOOK_URL;
    const secret = process.env.PATIENT_EMAIL_WEBHOOK_SECRET;
    const resetUrl = process.env.PATIENT_PASSWORD_RESET_URL;
    try {
      if (
        !endpoint ||
        !secret ||
        secret.length < 32 ||
        !resetUrl ||
        new URL(endpoint).protocol !== 'https:'
      )
        throw new Error();
      const reset = new URL(resetUrl);
      if (
        !['http:', 'https:'].includes(reset.protocol) ||
        (process.env.NODE_ENV === 'production' && reset.protocol !== 'https:')
      )
        throw new Error();
      return { endpoint, secret, resetUrl };
    } catch {
      throw new ServiceUnavailableException(
        'Chưa cấu hình dịch vụ khôi phục mật khẩu',
      );
    }
  }
  assertConfigured() {
    this.config();
  }
  async send(email: string, token: string) {
    const { endpoint, secret, resetUrl } = this.config();
    const url = new URL(resetUrl);
    url.hash = new URLSearchParams({ token }).toString();
    const timestamp = String(Date.now());
    const body = JSON.stringify({
      type: 'PATIENT_PASSWORD_RESET',
      to: email,
      resetUrl: url.toString(),
    });
    const signature = createHmac('sha256', secret)
      .update(`${timestamp}.${body}`)
      .digest('hex');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'X-Clinic-Timestamp': timestamp,
          'X-Clinic-Signature': signature,
        },
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error();
    } catch {
      throw new ServiceUnavailableException(
        'Dịch vụ email tạm thời chưa khả dụng',
      );
    }
  }
}
