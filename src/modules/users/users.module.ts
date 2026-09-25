import { Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Permission } from '../permissions/entities/permission.entity';
import { UserProvider } from './entities/user-provider.entity';
import { User } from './entities/user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { Patient } from '../patients/entities/patient.entity';
import { PatientsModule } from '../patients/patients.module';
import { UserPatientAccessModule } from '../user_patient_access/user-patient-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Permission, UserProvider, Patient]),
    PatientsModule,
    UserPatientAccessModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, JwtService],
  exports: [UsersService],
})
export class UsersModule {}
