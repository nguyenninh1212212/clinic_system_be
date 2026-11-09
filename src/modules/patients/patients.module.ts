import { UserPatientAccessModule } from '../user_patient_access/user-patient-access.module';
import { PatientProfileRequest } from './entities/patient-profile-request.entity';
import { Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Patient } from './entities/patient.entity';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';

@Module({
  imports: [
    UserPatientAccessModule,
    TypeOrmModule.forFeature([Patient, PatientProfileRequest]),
  ],
  controllers: [PatientsController],
  providers: [PatientsService, JwtService],
  exports: [PatientsService, TypeOrmModule],
})
export class PatientsModule {}
