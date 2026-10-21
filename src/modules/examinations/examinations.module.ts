import { UserPatientAccessModule } from '../user_patient_access/user-patient-access.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ExaminationsService } from './examinations.service';
import { ExaminationsController } from './examinations.controller';
import { Examination } from './entities/examination.entity';

@Module({
  imports: [UserPatientAccessModule, TypeOrmModule.forFeature([Examination])],
  controllers: [ExaminationsController],
  providers: [ExaminationsService, JwtService],
  exports: [ExaminationsService],
})
export class ExaminationsModule {}
