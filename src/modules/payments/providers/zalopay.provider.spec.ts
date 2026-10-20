/* eslint-disable @typescript-eslint/require-await -- Test doubles and legacy SQL fixtures deliberately exercise untyped boundaries. */
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { ZaloPayProvider, parseProviderJson } from './zalopay.provider';
import { transition, vietnamDate, vnd } from '../../../utils/commerce.utils';

describe('ZaloPay protocol and financial invariants', () => {
  const provider = new ZaloPayProvider(
    new ConfigService({
      ZALOPAY_APP_ID: '123',
      ZALOPAY_KEY1: 'create-test-key',
      ZALOPAY_KEY2: 'callback-test-key',
    }),
  );
  const data =
    '{"app_id":123,"app_trans_id":"261020_order","zp_trans_id":261020123456789123,"amount":5000}';
  const mac = (key: string) =>
    createHmac('sha256', key).update(data).digest('hex');
  afterEach(() => jest.restoreAllMocks());
  it('verifies KEY2 and preserves int64 transaction IDs', () => {
    expect(
      provider.verifyCallback(data, mac('callback-test-key')).zp_trans_id,
    ).toBe('261020123456789123');
  });
  it.each(['bad', '0'.repeat(64)])(
    'rejects malformed or incorrect MAC %s',
    (signature) => {
      expect(() => provider.verifyCallback(data, signature)).toThrow();
    },
  );
  it('does not accept create key for callback', () =>
    expect(() =>
      provider.verifyCallback(data, mac('create-test-key')),
    ).toThrow());
  it('rejects a different merchant even with a valid signature', () => {
    const wrong = data.replace('123,', '124,');
    expect(() =>
      provider.verifyCallback(
        wrong,
        createHmac('sha256', 'callback-test-key').update(wrong).digest('hex'),
      ),
    ).toThrow();
  });
  it('signs query using KEY1', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => ' {"return_code":3}',
    } as Response);
    await provider.query('261020_order');
    const params = fetchMock.mock.calls[0][1]!.body as URLSearchParams;
    expect(params.get('mac')).toBe(
      createHmac('sha256', 'create-test-key')
        .update('123|261020_order|create-test-key')
        .digest('hex'),
    );
  });
  it('keeps HTTP timeouts ambiguous instead of inventing success', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('timeout'));
    await expect(provider.query('261020_order')).rejects.toThrow(
      'Chưa xác định',
    );
  });
  it('retains refund reference precision', () =>
    expect(
      parseProviderJson('{"refund_id":123456789012345678}').refund_id,
    ).toBe('123456789012345678'));
  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    null,
    '',
    '1e3',
    '100.50',
    Number.MAX_SAFE_INTEGER,
  ])('rejects invalid VND %s', (amount) => expect(() => vnd(amount)).toThrow());
  it('accepts exact PostgreSQL numeric whole VND', () =>
    expect(vnd('15000.00')).toBe(15000));
  it('uses the Vietnam business day near midnight UTC', () =>
    expect(vietnamDate(new Date('2026-10-19T18:00:00Z'))).toBe('2026-10-20'));
  it('disallows dispensing before ready', () =>
    expect(() => transition('dispensing', 'PENDING', 'DISPENSED')).toThrow());
  it('disallows paying an already paid invoice', () =>
    expect(() => transition('invoice', 'PAID', 'PAID')).toThrow());
});
