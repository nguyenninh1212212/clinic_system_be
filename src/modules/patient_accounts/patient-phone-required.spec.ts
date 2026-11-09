import { PatientAccountsService } from './patient-accounts.service';
import { PatientAuthProvider } from './entities/patient-auth-provider.entity';
import { AuthProvider } from '../../core/enums/commom.enum';
import { ValidationPipe } from '@nestjs/common';
import { RegisterPatientAccountDto } from './dto/patient-account.dto';

describe('Patient account phone requirement', () => {
  it('rejects email registration without a phone number', async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true });
    await expect(
      pipe.transform(
        {
          email: 'patient@example.com',
          fullName: 'Patient',
          password: 'Password123',
        },
        { type: 'body', metatype: RegisterPatientAccountDto },
      ),
    ).rejects.toThrow();
  });
  it('does not persist a new social account without a verified phone', async () => {
    const accounts = {
      save: jest.fn(),
      existsBy: jest.fn().mockResolvedValue(false),
    };
    const manager = {
      getRepository: (entity) =>
        entity === PatientAuthProvider
          ? { findOneBy: jest.fn().mockResolvedValue(null) }
          : accounts,
    };
    const db: any = { transaction: (fn) => fn(manager) };
    const sessions: any = { issue: jest.fn() };
    const service = new PatientAccountsService(
      db,
      {} as any,
      sessions,
      {} as any,
      {} as any,
    );
    await expect(
      service.loginWithSocialProfile({
        provider: AuthProvider.GOOGLE,
        providerId: 'google',
      }),
    ).rejects.toThrow();
    expect(accounts.save).not.toHaveBeenCalled();
    expect(sessions.issue).not.toHaveBeenCalled();
  });
  it('rejects malformed phone numbers before registering an email account', async () => {
    const db: any = { transaction: jest.fn() };
    const service = new PatientAccountsService(
      db,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    await expect(
      service.register({
        phone: '123',
        email: 'patient@example.com',
        fullName: 'Patient',
        password: 'Password123',
      }),
    ).rejects.toThrow();
    expect(db.transaction).not.toHaveBeenCalled();
  });
});
