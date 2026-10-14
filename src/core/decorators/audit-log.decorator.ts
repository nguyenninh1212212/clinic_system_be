import { SetMetadata } from '@nestjs/common';

export const AUDIT_LOG_ENTITY_KEY = 'audit_log_entity';

/** Enable automatic audit logging for a controller route. */
export const AuditLog = (entityName: string) =>
  SetMetadata(AUDIT_LOG_ENTITY_KEY, entityName);
