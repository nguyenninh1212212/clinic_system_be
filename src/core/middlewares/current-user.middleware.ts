import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { RequestContext } from 'nestjs-request-context';

@Injectable()
export class CurrentUserMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    if (req.user?.accountType === 'STAFF' && req.user.id) {
      (
        RequestContext.currentContext.req as { currentUserId: string }
      ).currentUserId = req.user.id;
    }
    next();
  }
}
