import { ValidationPipe } from '@nestjs/common';
import { ForgotPatientPasswordDto, ResetPatientPasswordDto } from './patient-account.dto';

describe('Phone recovery request validation', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  it('accepts phone without requiring email', async () => {
    await expect(pipe.transform({ phone: '0901234567' }, { type: 'body', metatype: ForgotPatientPasswordDto }))
      .resolves.toEqual({ phone: '0901234567' });
  });
  it('rejects the retired email request', async () => {
    await expect(pipe.transform({ email: 'patient@example.com' }, { type: 'body', metatype: ForgotPatientPasswordDto }))
      .rejects.toThrow();
  });
  it('accepts a challenge and six-digit OTP to reset the password', async () => {
    const body = { challengeId: '7cfe28a7-8c72-4c5b-a93c-e47ca2b36c90', otp: '123456', password: 'Password123' };
    await expect(pipe.transform(body, { type: 'body', metatype: ResetPatientPasswordDto })).resolves.toEqual(body);
  });
});
