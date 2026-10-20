import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('consumed_events')
export class ConsumedEvent {
  @PrimaryColumn({ name: 'consumer_name', type: 'varchar' })
  consumerName: string;
  @PrimaryColumn({ name: 'event_id', type: 'uuid' }) eventId: string;
  @CreateDateColumn({ name: 'processed_at', type: 'timestamptz' })
  processedAt: Date;
}
