import { UserPatientAccessModule } from '../../user_patient_access/user-patient-access.module';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ClinicalAccessGuard } from '../../../core/guards/clinical-access.guard';
import { CommerceAccessController } from './commerce-access.controller';
import { CommerceAccessService } from './commerce-access.service';

@Module({
  imports: [UserPatientAccessModule, JwtModule.register({})],
  controllers: [CommerceAccessController],
  providers: [CommerceAccessService, ClinicalAccessGuard],
  exports: [CommerceAccessService, ClinicalAccessGuard, JwtModule],
})
export class CommerceAccessModule {}
