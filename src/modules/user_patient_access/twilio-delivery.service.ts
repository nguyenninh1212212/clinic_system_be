import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';

@Injectable()
export class TwilioDeliveryService {
  private readonly logger = new Logger(TwilioDeliveryService.name);
  private config() {
    const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
    const digestSecret = process.env.PATIENT_IDENTITY_OTP_SECRET;
    if (
      !accountSid ||
      !/^AC[0-9a-fA-F]{32}$/.test(accountSid) ||
      !authToken ||
      !serviceSid ||
      !/^VA[0-9a-fA-F]{32}$/.test(serviceSid) ||
      !digestSecret ||
      digestSecret.length < 32
    )
      throw new ServiceUnavailableException(
        'Chưa cấu hình đầy đủ Twilio để gửi OTP',
      );
    return {
      accountSid,
      authToken,
      serviceSid,
      digestSecret,
    };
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
    return `+${normalized}`;
  }

  private async request(
    resource: string,
    body: URLSearchParams,
  ): Promise<{ status: string; sid: string } | null> {
    const { accountSid, authToken, serviceSid } = this.config();
    let diagnostic = 'network or invalid response';
    try {
      const response = await fetch(
        `https://verify.twilio.com/v2/Services/${serviceSid}/${resource}`,
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          headers: {
            Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: body.toString(),
        },
      );
      if (resource === 'VerificationCheck' && response.status === 404)
        return null;
      if (!response.ok) {
        diagnostic = `HTTP ${response.status}`;
        const errorBody: unknown = await response.json().catch(() => null);
        if (
          errorBody &&
          typeof errorBody === 'object' &&
          'code' in errorBody &&
          typeof errorBody.code === 'number' &&
          Number.isInteger(errorBody.code) &&
          errorBody.code >= 10000 &&
          errorBody.code <= 99999
        )
          diagnostic += `, Twilio code ${errorBody.code}`;
        throw new Error('Twilio Verify HTTP failure');
      }
      const result: unknown = await response.json();
      if (
        !result ||
        typeof result !== 'object' ||
        !('sid' in result) ||
        typeof result.sid !== 'string' ||
        !/^VE[0-9a-fA-F]{32}$/.test(result.sid) ||
        !('status' in result) ||
        typeof result.status !== 'string'
      )
        throw new Error('Invalid Verify response');
      return { sid: result.sid, status: result.status };
    } catch {
      // Provider messages and network errors can contain phone numbers or secrets.
      this.logger.error(`Twilio Verify request failed: ${diagnostic}`);
      throw new ServiceUnavailableException(
        'Twilio Verify temporarily unavailable',
      );
    }
  }

  async send(phone: string, expiresAt: Date): Promise<string> {
    if (
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now()
    )
      throw new ServiceUnavailableException('Invalid expiration time');
    const result = await this.request(
      'Verifications',
      new URLSearchParams({
        To: this.normalizePhone(phone),
        Channel: 'sms',
      }),
    );
    if (!result || result.status !== 'pending')
      throw new ServiceUnavailableException(
        'Twilio Verify did not start verification',
      );
    return result.sid;
  }

  async check(verificationSid: string, code: string): Promise<boolean> {
    if (!/^VE[0-9a-fA-F]{32}$/.test(verificationSid) || !/^\d{6}$/.test(code))
      return false;
    const result = await this.request(
      'VerificationCheck',
      new URLSearchParams({
        VerificationSid: verificationSid,
        Code: code,
      }),
    );
    return result?.sid === verificationSid && result.status === 'approved';
  }
}
