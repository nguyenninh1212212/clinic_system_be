import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { RequestContext } from 'nestjs-request-context';
import { JwtPayloadDto } from 'src/modules/auth/dto/jwt.dto';

@Injectable()
export class CurrentUserInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler<any>,
  ): Observable<any> {
    const req: { user: JwtPayloadDto; currentUserId: string } = context
      .switchToHttp()
      .getRequest();
    const currentUserId = req.user?.id;
    const requestContext: { user: JwtPayloadDto; currentUserId: string } =
      RequestContext.currentContext?.req;
    if (currentUserId) {
      req.currentUserId = currentUserId;
    }
    if (currentUserId && requestContext) {
      requestContext.currentUserId = currentUserId;
    }
    return next.handle();
  }
}
