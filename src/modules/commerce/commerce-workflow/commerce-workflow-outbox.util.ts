import { OutboxEvent } from './entities/outbox-event.entity';
import { EntityManager } from 'typeorm';

export async function enqueue(
  manager: EntityManager,
  type: string,
  aggregateId: string,
  payload: Record<string, unknown>,
  key = `${type}:${aggregateId}`,
): Promise<void> {
  await manager
    .getRepository(OutboxEvent)
    .createQueryBuilder()
    .insert()
    .values({
      eventType: type,
      aggregateId,
      dedupeKey: key,
      payload: () => ':payload',
    })
    .setParameter('payload', JSON.stringify(payload))
    .orIgnore()
    .execute();
}
