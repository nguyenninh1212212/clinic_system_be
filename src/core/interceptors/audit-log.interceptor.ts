import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, Observable, mergeMap } from 'rxjs';
import { AuditLogsService } from 'src/modules/audit_logs/audit_logs.service';
import { AuditAction } from 'src/modules/audit_logs/entities/audit_log.entity';
import { RequestContext } from 'nestjs-request-context';
import { AUDIT_LOG_ENTITY_KEY } from '../decorators/audit-log.decorator';
import { AccountType } from '../identity/account-type';
import type { Request } from 'express';
const ACTION_BY_METHOD: Record<string, AuditAction | undefined> = {
  POST: AuditAction.CREATE,
  PUT: AuditAction.UPDATE,
  PATCH: AuditAction.UPDATE,
  DELETE: AuditAction.DELETE,
};

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const entityName = this.reflector.get<string>(
      AUDIT_LOG_ENTITY_KEY,
      context.getHandler(),
    );
    const action = ACTION_BY_METHOD[request.method];

    if (!entityName || !action) return next.handle();

    return next.handle().pipe(
      mergeMap((result: { id: any }) =>
        from(
          this.auditLogsService
            .log({
              userId:
                request.user?.accountType === AccountType.STAFF
                  ? request.user.id
                  : undefined,
              patientAccountId:
                request.user?.accountType === AccountType.PATIENT
                  ? request.user.id
                  : undefined,
              action,
              entityName,
              entityId:
                request.params?.id ??
                (result?.id === undefined ? undefined : String(result.id)),
              oldValue: action === AuditAction.DELETE ? result : undefined,
              newValue:
                action === AuditAction.DELETE
                  ? undefined
                  : (result ?? request.body),
              ipAddress: this.getIpAddress(request),
              userAgent: Array.isArray(request.headers?.['user-agent'])
                ? request.headers['user-agent'][0]
                : request.headers?.['user-agent'],
            })
            .then(() => result),
        ),
      ),
    );
  }

  private getIpAddress(request: Request): string | undefined {
    const forwardedFor = request.headers?.['x-forwarded-for'];
    if (Array.isArray(forwardedFor)) {
      return forwardedFor[0]?.split(',')[0]?.trim() ?? request.ip;
    }
    return forwardedFor?.split(',')[0]?.trim() ?? request.ip;
  }
}
