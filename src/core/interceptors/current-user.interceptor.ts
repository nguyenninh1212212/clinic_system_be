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
    if (req.user && req.user.id) {
      RequestContext.currentContext.req.currentUserId = req.user.id;
    }
    return next.handle();
  }
}
