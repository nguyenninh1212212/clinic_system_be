import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import type {
  PaymentProvider,
  ProviderResult,
  Settlement,
} from './payment-provider';
import { vnd } from '../../../utils/commerce.utils';

/** Preserve provider int64 references before JSON.parse can round them. */
export function parseProviderJson<T = Record<string, unknown>>(raw: string): T {
  return JSON.parse(
    raw.replace(/("(?:zp_trans_id|refund_id)"\s*:\s*)(\d+)/g, '$1"$2"'),
  ) as T;
}

@Injectable()
export class ZaloPayProvider implements PaymentProvider {
  constructor(private readonly config: ConfigService) {}

  private required(name: string): string {
    const value = this.config.get<string>(name);
    if (!value)
      throw new ServiceUnavailableException('Chưa cấu hình ZaloPay Sandbox');
    return value;
  }
  get appId(): string {
    return this.required('ZALOPAY_APP_ID');
  }
  assertConfigured(): void {
    if (!/^\d+$/.test(this.appId))
      throw new ServiceUnavailableException('ZaloPay APP_ID không hợp lệ');
    this.required('ZALOPAY_KEY1');
    this.required('ZALOPAY_KEY2');
    this.endpoint('ZALOPAY_CREATE_ORDER_URL', 'create');
    this.endpoint('ZALOPAY_QUERY_ORDER_URL', 'query');
    const callback = new URL(this.required('ZALOPAY_CALLBACK_URL'));
    const redirect = new URL(this.required('ZALOPAY_REDIRECT_URL'));
    if (
      callback.protocol !== 'https:' ||
      !['https:', 'http:'].includes(redirect.protocol)
    )
      throw new ServiceUnavailableException(
        'Cấu hình URL ZaloPay không hợp lệ',
      );
  }
  private sign(data: string, key = 'ZALOPAY_KEY1'): string {
    return createHmac('sha256', this.required(key)).update(data).digest('hex');
  }
  private endpoint(name: string, path: string): string {
    const value =
      this.config.get<string>(name) ||
      `https://sb-openapi.zalopay.vn/v2/${path}`;
    const url = new URL(value);
    if (
      url.origin !== 'https://sb-openapi.zalopay.vn' ||
      url.pathname !== `/v2/${path}` ||
      url.username ||
      url.password ||
      url.search
    ) {
      throw new ServiceUnavailableException(
        'Endpoint ZaloPay phải dùng Sandbox API v2',
      );
    }
    return url.toString();
  }
  private async post(
    name: string,
    path: string,
    params: Record<string, string>,
  ): Promise<ProviderResult> {
    try {
      const response = await fetch(this.endpoint(name, path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Provider HTTP error');
      const result = parseProviderJson<ProviderResult>(await response.text());
      if (!Number.isInteger(result.return_code))
        throw new Error('Invalid provider response');
      return result;
    } catch {
      // Do not attach request headers, MAC, callback payload or credentials to errors.
      throw new ServiceUnavailableException(
        'Chưa xác định kết quả ZaloPay; hệ thống sẽ truy vấn lại',
      );
    }
  }
  async create(
    appTransId: string,
    invoiceId: string,
    amount: number,
    expiresAt: Date,
  ): Promise<ProviderResult> {
    const callback = new URL(this.required('ZALOPAY_CALLBACK_URL'));
    const redirect = new URL(this.required('ZALOPAY_REDIRECT_URL'));
    if (
      callback.protocol !== 'https:' ||
      !['http:', 'https:'].includes(redirect.protocol)
    )
      throw new ServiceUnavailableException(
        'URL callback/redirect không hợp lệ',
      );
    const params = {
      app_id: this.appId,
      app_trans_id: appTransId,
      app_user: 'clinic_patient',
      amount: String(vnd(amount)),
      app_time: String(Date.now()),
      item: '[]',
      embed_data: JSON.stringify({
        invoiceId,
        redirecturl: redirect.toString(),
      }),
      description: `Thanh toan hoa don ${invoiceId}`,
      callback_url: callback.toString(),
      expire_duration_seconds: String(
        Math.max(300, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)),
      ),
      bank_code: '',
    };
    const mac = this.sign(
      [
        params.app_id,
        appTransId,
        params.app_user,
        params.amount,
        params.app_time,
        params.embed_data,
        params.item,
      ].join('|'),
    );
    const result = await this.post('ZALOPAY_CREATE_ORDER_URL', 'create', {
      ...params,
      mac,
    });
    if (result.order_url && new URL(result.order_url).protocol !== 'https:')
      throw new ServiceUnavailableException('Checkout URL không hợp lệ');
    return result;
  }
  query(appTransId: string): Promise<ProviderResult> {
    return this.post('ZALOPAY_QUERY_ORDER_URL', 'query', {
      app_id: this.appId,
      app_trans_id: appTransId,
      mac: this.sign(
        `${this.appId}|${appTransId}|${this.required('ZALOPAY_KEY1')}`,
      ),
    });
  }
  verifyCallback(data: string, mac: string): Settlement {
    if (
      !/^[a-f0-9]{64}$/i.test(mac) ||
      !timingSafeEqual(
        Buffer.from(mac, 'hex'),
        Buffer.from(this.sign(data, 'ZALOPAY_KEY2'), 'hex'),
      )
    ) {
      throw new BadRequestException('Chữ ký callback không hợp lệ');
    }
    let parsed: Settlement;
    try {
      parsed = parseProviderJson<Settlement>(data);
    } catch {
      throw new BadRequestException('Callback không hợp lệ');
    }
    if (
      String(parsed.app_id) !== this.appId ||
      typeof parsed.app_trans_id !== 'string' ||
      typeof parsed.zp_trans_id !== 'string' ||
      !/^\d+$/.test(parsed.zp_trans_id)
    ) {
      throw new BadRequestException('Merchant hoặc giao dịch không hợp lệ');
    }
    vnd(parsed.amount);
    return parsed;
  }
  refund(
    refundId: string,
    zpTransId: string,
    amount: number,
  ): Promise<ProviderResult> {
    const timestamp = String(Date.now());
    const description = 'Clinic invoice refund';
    return this.post('ZALOPAY_REFUND_URL', 'refund', {
      app_id: this.appId,
      m_refund_id: refundId,
      zp_trans_id: zpTransId,
      amount: String(vnd(amount)),
      timestamp,
      description,
      mac: this.sign(
        `${this.appId}|${zpTransId}|${amount}|${description}|${timestamp}`,
      ),
    });
  }
  queryRefund(refundId: string): Promise<ProviderResult> {
    const timestamp = String(Date.now());
    return this.post('ZALOPAY_QUERY_REFUND_URL', 'query_refund', {
      app_id: this.appId,
      m_refund_id: refundId,
      timestamp,
      mac: this.sign(`${this.appId}|${refundId}|${timestamp}`),
    });
  }
}
