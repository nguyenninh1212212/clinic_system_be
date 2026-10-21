import { PatientIdentityLinkService } from './patient-identity-link.service';
import { ZaloZnsDeliveryService } from './zalo-zns-delivery.service';
import { PatientIdentityChallenge } from './entities/patient-identity-challenge.entity';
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
      PatientIdentityChallenge,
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
    ZaloZnsDeliveryService,
  ],
  exports: [UserPatientAccessService],
})
export class UserPatientAccessModule {}
