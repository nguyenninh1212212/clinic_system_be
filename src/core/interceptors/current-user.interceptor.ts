import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { RequestContext } from 'nestjs-request-context';

@Injectable()
export class CurrentUserInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler<any>,
  ): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const currentUserId = req.user?.id;
    const requestContext = RequestContext.currentContext?.req;
    if (currentUserId) {
      req.currentUserId = currentUserId;
    }
    if (currentUserId && requestContext) {
      requestContext.currentUserId = currentUserId;
    }
    return next.handle();
  }
}
