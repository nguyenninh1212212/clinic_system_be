import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DoctorsService } from './doctors.service';
import { DoctorsController } from './doctors.controller';
import { Doctor } from './entities/doctor.entity';
import { DoctorShift } from './entities/doctor-shift.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Doctor, DoctorShift])],
  controllers: [DoctorsController],
  providers: [DoctorsService, JwtService],
  exports: [DoctorsService],
})
export class DoctorsModule {}
