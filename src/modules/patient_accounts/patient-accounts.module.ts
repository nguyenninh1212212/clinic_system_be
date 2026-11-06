import { AdminPatientAccountsController } from './admin-patient-accounts.controller';
import { AdminPatientAccountsService } from './admin-patient-accounts.service';
import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PatientAccount } from './entities/patient-account.entity';
import { PatientAuthProvider } from './entities/patient-auth-provider.entity';
import { PatientPasswordReset } from './entities/patient-password-reset.entity';
import { PatientAccountsService } from './patient-accounts.service';
import { PasswordResetDeliveryService } from './password-reset-delivery.service';
import { PhonePasswordResetService } from './phone-password-reset.service';
import { SocialPhoneRegistrationService } from './social-phone-registration.service';
import { SpeedSmsDeliveryService } from '../user_patient_access/speedsms-delivery.service';
import { PatientAuthController } from '../auth/patient-auth.controller';
import { SocialAuthService } from '../auth/social-auth.service';
import { GoogleStrategy } from '../auth/strategies/google.strategy';
import { FacebookStrategy } from '../auth/strategies/facebook.strategy';
import {
  FacebookOAuthGuard,
  GoogleOAuthGuard,
} from '../../core/guards/social-oauth.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PatientAccount,
      PatientAuthProvider,
      PatientPasswordReset,
    ]),
    PassportModule.register({ session: false }),
  ],
  controllers: [PatientAuthController, AdminPatientAccountsController],
  providers: [
    PatientAccountsService,
    AdminPatientAccountsService,
    PasswordResetDeliveryService,
    PhonePasswordResetService,
    SocialPhoneRegistrationService,
    SpeedSmsDeliveryService,
    SocialAuthService,
    GoogleStrategy,
    FacebookStrategy,
    GoogleOAuthGuard,
    FacebookOAuthGuard,
  ],
  exports: [PatientAccountsService],
})
export class PatientAccountsModule {}
