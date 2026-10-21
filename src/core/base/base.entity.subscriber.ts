import {
  DataSource,
  EntitySubscriberInterface,
  EventSubscriber,
  InsertEvent,
  UpdateEvent,
} from 'typeorm';
import { BaseEntity } from 'src/modules/base/base.entity';
import { RequestContext } from 'nestjs-request-context';

@EventSubscriber()
export class BaseEntitySubscriber implements EntitySubscriberInterface<BaseEntity> {
  constructor(dataSource: DataSource) {
    dataSource.subscribers.push(this);
  }

  beforeInsert(event: InsertEvent<BaseEntity>) {
    if (!this.isBaseEntity(event.metadata.target)) return;

    const currentUserId = (
      RequestContext.currentContext?.req as { currentUserId: string }
    )?.currentUserId;
    const patientId = (
      RequestContext.currentContext?.req as { currentPatientAccountId?: string }
    )?.currentPatientAccountId;
    if (patientId) {
      event.entity.createdByPatientAccountId = patientId;
      event.entity.updatedByPatientAccountId = patientId;
    }
    if (currentUserId) {
      event.entity.createdBy = currentUserId;
      event.entity.updatedBy = currentUserId;
    }
  }

  beforeUpdate(event: UpdateEvent<BaseEntity>) {
    if (!this.isBaseEntity(event.metadata.target)) return;

    const currentUserId = (
      RequestContext.currentContext?.req as { currentUserId: string }
    )?.currentUserId;
    const patientId = (
      RequestContext.currentContext?.req as { currentPatientAccountId?: string }
    )?.currentPatientAccountId;
    if (patientId && event.entity)
      event.entity.updatedByPatientAccountId = patientId;
    if (currentUserId && event.entity) {
      event.entity.updatedBy = currentUserId;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  private isBaseEntity(target: Function | string): boolean {
    return (
      typeof target === 'function' &&
      (target === BaseEntity || target.prototype instanceof BaseEntity)
    );
  }
}
