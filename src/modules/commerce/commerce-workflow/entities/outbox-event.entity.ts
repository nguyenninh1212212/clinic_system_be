import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('outbox_events')
export class OutboxEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'event_type', type: 'varchar', nullable: false })
  eventType: string;
  @Column({ name: 'aggregate_id', type: 'uuid', nullable: false })
  aggregateId: string;
  @Column({ name: 'dedupe_key', type: 'varchar', nullable: false })
  dedupeKey: string;
  @Column({ name: 'payload', type: 'jsonb', nullable: false }) payload: Record<
    string,
    unknown
  >;
  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
