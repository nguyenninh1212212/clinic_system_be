import { BadRequestException, ConflictException } from '@nestjs/common';
import { TRANSITIONS } from '../core/enums/commom.enum';

export function vnd(value: unknown): number {
  if (typeof value !== 'string' && typeof value !== 'number')
    throw new BadRequestException('Số tiền không hợp lệ');
  if (typeof value === 'string' && !/^\d+(\.0{1,2})?$/.test(value))
    throw new BadRequestException('Giá phải là số nguyên VND');
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 999_999_999_999)
    throw new BadRequestException('Số tiền VND không hợp lệ');
  return amount;
}

export function transition(kind: string, from: string, to: string): void {
  if (!TRANSITIONS[kind]?.[from]?.includes(to))
    throw new ConflictException(
      `Không thể chuyển ${kind} từ ${from} sang ${to}`,
    );
}

export function vietnamDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function validPrescription(
  prescription: {
    status: string;
    validUntil?: string | Date | null;
  } | null,
): void {
  if (
    !prescription ||
    prescription.status !== 'ISSUED' ||
    (prescription.validUntil &&
      String(
        prescription.validUntil instanceof Date
          ? vietnamDate(prescription.validUntil)
          : prescription.validUntil,
      ).slice(0, 10) < vietnamDate())
  ) {
    throw new ConflictException(
      'Đơn thuốc chưa phát hành, đã hủy hoặc hết hiệu lực',
    );
  }
}
