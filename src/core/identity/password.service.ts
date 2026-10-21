import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

@Injectable()
export class PasswordService {
  hash(password: string): Promise<string> {
    if (
      typeof password !== 'string' ||
      password.length < 6 ||
      Buffer.byteLength(password, 'utf8') > 72
    )
      throw new BadRequestException(
        'Mật khẩu cần ít nhất 6 ký tự và tối đa 72 byte',
      );
    return bcrypt.hash(password, 12);
  }
  compare(password: string, hash: string): Promise<boolean> {
    return typeof password === 'string' &&
      Buffer.byteLength(password, 'utf8') <= 72
      ? bcrypt.compare(password, hash)
      : Promise.resolve(false);
  }
}
