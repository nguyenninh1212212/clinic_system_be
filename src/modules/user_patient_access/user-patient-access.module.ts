import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { UserPatientAccessService } from './user-patient-access.service';
import { UserPatientAccessController } from './user-patient-access.controller';
import { UserPatientAccess } from './entities/user-patient-access.entity';
import { Patient } from '../patients/entities/patient.entity';

@Module({
  imports: [TypeOrmModule.forFeature([UserPatientAccess, Patient])],
  controllers: [UserPatientAccessController],
  providers: [UserPatientAccessService, JwtService],
  exports: [UserPatientAccessService],
})
export class UserPatientAccessModule {}
