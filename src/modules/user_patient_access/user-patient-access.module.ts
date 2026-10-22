import { PatientIdentityLinkService } from './patient-identity-link.service';
import { SpeedSmsDeliveryService } from './speedsms-delivery.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserPatientAccessService } from './user-patient-access.service';
import { UserPatientAccessController } from './user-patient-access.controller';
import { PatientProfileAccess } from './entities/user-patient-access.entity';
import { ProfileLinkVerification } from './entities/profile-link-verification.entity';
import { Patient } from '../patients/entities/patient.entity';
import { PatientAccount } from '../patient_accounts/entities/patient-account.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PatientProfileAccess,
      ProfileLinkVerification,
      Patient,
      PatientAccount,
    ]),
  ],
  controllers: [UserPatientAccessController],
  providers: [
    UserPatientAccessService,
    PatientIdentityLinkService,
    SpeedSmsDeliveryService,
  ],
  exports: [UserPatientAccessService],
})
export class UserPatientAccessModule {}
