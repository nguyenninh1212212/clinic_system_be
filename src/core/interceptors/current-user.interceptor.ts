import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { RequestContext } from 'nestjs-request-context';
import { AccountActor, AccountType } from '../identity/account-type';

@Injectable()
export class CurrentUserInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<{
      user?: AccountActor;
      currentUserId?: string;
      currentPatientAccountId?: string;
    }>();
    const target = RequestContext.currentContext?.req as typeof req | undefined;
    const currentUserId =
      req.user?.accountType === AccountType.STAFF ? req.user.id : undefined;
    const currentPatientAccountId =
      req.user?.accountType === AccountType.PATIENT ? req.user.id : undefined;
    Object.assign(req, { currentUserId, currentPatientAccountId });
    if (target)
      Object.assign(target, { currentUserId, currentPatientAccountId });
    return next.handle();
  }
}
