import { Module } from '@nestjs/common';
import { MedicalAuthController } from './medical-auth.controller';
import { PatientAuthController } from './patient-auth.controller';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { LoggerModule } from 'src/core/logger/logger.module';
import { SocialAuthService } from './social-auth.service';
import { PassportModule } from '@nestjs/passport';
import { GoogleStrategy } from './strategies/google.strategy';
import { FacebookStrategy } from './strategies/facebook.strategy';
import {
  FacebookOAuthGuard,
  GoogleOAuthGuard,
} from '../../core/guards/social-oauth.guard';

@Module({
  imports: [
    UsersModule,
    PassportModule.register({ session: false }),
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '1h' },
    }),
    LoggerModule,
  ],
  controllers: [AuthController, PatientAuthController, MedicalAuthController],
  providers: [
    AuthService,
    JwtService,
    SocialAuthService,
    GoogleStrategy,
    FacebookStrategy,
    GoogleOAuthGuard,
    FacebookOAuthGuard,
  ],
  exports: [AuthService],
})
export class AuthModule {}
