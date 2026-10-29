import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { SessionService } from '../identity/session.service';
import { AccountActor, AccountType } from '../identity/account-type';

@Injectable()
export class JwtGuard implements CanActivate {
  protected readonly types: readonly AccountType[] = [AccountType.STAFF];
  constructor(protected readonly sessions: SessionService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers: { authorization?: string };
      user?: AccountActor;
    }>();
    const [scheme, token, extra] =
      request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token || extra)
      throw new UnauthorizedException('You should not be here');
    request.user = await this.sessions.authenticate(token);
    return true;
  }
}
@Injectable()
export class PatientJwtGuard extends JwtGuard {
  protected readonly types = [AccountType.PATIENT];
}
@Injectable()
export class AnyAccountJwtGuard extends JwtGuard {
  protected readonly types = [
    AccountType.STAFF,
    AccountType.PATIENT,
    AccountType.DOCTOR,
  ];
}
