import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthService } from './auth.service';
import { MedicalAuthController } from './medical-auth.controller';

@Module({
  imports: [UsersModule],
  controllers: [MedicalAuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
