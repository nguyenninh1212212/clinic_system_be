import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { LoggerModule } from 'src/core/logger/logger.module';
import { SocialAuthService } from './social-auth.service';

@Module({
  imports: [
    UsersModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '1h' },
    }),
    LoggerModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtService, SocialAuthService],
  exports: [AuthService],
})
export class AuthModule {}
