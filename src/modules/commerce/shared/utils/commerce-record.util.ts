import { ObjectLiteral, Repository } from 'typeorm';

export function commerceRecord<T extends ObjectLiteral & { id: string }>(
  repository: Repository<T>,
  entity: T,
): Record<string, unknown> & { id: string } {
  const record: Record<string, unknown> = {};
  for (const column of repository.metadata.columns) {
    const value: unknown = column.getEntityValue(entity);
    if (value !== undefined) record[column.databaseName] = value;
  }
  return { ...record, id: entity.id };
}
