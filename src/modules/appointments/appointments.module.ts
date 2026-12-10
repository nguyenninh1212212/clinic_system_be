import { UserPatientAccessModule } from '../user_patient_access/user-patient-access.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsConsumer } from './appointments.consumer';
import { Appointment } from './entities/appointment.entity';
import { ExaminationsModule } from '../examinations/examinations.module';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import { AppointmentsModule as AppointmentsModuleGateway } from 'src/gateway/appointments/appointments.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    UserPatientAccessModule,
    TypeOrmModule.forFeature([Appointment, DoctorShift]),
    ExaminationsModule,
    AppointmentsModuleGateway,
    NotificationsModule,
  ],
  controllers: [AppointmentsController, AppointmentsConsumer],
  providers: [AppointmentsService, JwtService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
