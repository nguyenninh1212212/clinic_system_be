import { BadRequestException } from '@nestjs/common';

export function patientPhone(value: string): string {
  const phone = value
    .trim()
    .replace(/[\s().-]/g, '')
    .replace(/^(?:\+84|84)/, '0');
  if (!/^0[35789]\d{8}$/.test(phone))
    throw new BadRequestException('Số điện thoại không hợp lệ');
  return phone;
}
export function phoneVariants(phone: string): string[] {
  return [phone, `84${phone.slice(1)}`, `+84${phone.slice(1)}`];
}
