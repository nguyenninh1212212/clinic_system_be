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
export class BaseEntitySubscriber
  implements EntitySubscriberInterface<BaseEntity>
{
  constructor(dataSource: DataSource) {
    dataSource.subscribers.push(this);
  }

  listenTo() {
    return BaseEntity;
  }

  beforeInsert(event: InsertEvent<BaseEntity>) {
    const currentUserId = RequestContext.currentContext?.req?.currentUserId;
    if (currentUserId) {
      event.entity.createdBy = currentUserId;
      event.entity.updatedBy = currentUserId;
    }
  }

  beforeUpdate(event: UpdateEvent<BaseEntity>) {
    const currentUserId = RequestContext.currentContext?.req?.currentUserId;
    if (currentUserId && event.entity) {
      event.entity.updatedBy = currentUserId;
    }
  }
}
