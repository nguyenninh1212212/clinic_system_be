import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { Appointment } from './entities/appointment.entity';
import { ExaminationsModule } from '../examinations/examinations.module';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Appointment, DoctorShift]), ExaminationsModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, JwtService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
