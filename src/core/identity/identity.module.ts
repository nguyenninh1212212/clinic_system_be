import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { SessionService } from './session.service';
import { PasswordService } from './password.service';
import {
  JwtGuard,
  PatientJwtGuard,
  AnyAccountJwtGuard,
} from '../guards/jwt.guard';

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    SessionService,
    PasswordService,
    JwtGuard,
    PatientJwtGuard,
    AnyAccountJwtGuard,
  ],
  exports: [
    SessionService,
    PasswordService,
    JwtGuard,
    PatientJwtGuard,
    AnyAccountJwtGuard,
  ],
})
export class IdentityModule {}
