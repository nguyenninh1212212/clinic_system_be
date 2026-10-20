import { CommerceWorkflowModule } from '../commerce/commerce-workflow/commerce-workflow.module';
import { PharmacyModule } from '../pharmacy/pharmacy.module';
import { MedicinesModule } from '../medicines/medicines.module';
import { PrescriptionsModule } from '../prescriptions/prescriptions.module';
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- Test doubles and legacy SQL fixtures deliberately exercise untyped boundaries. */
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { RedisService } from '../../core/cache/redis-cache.service';
import { PaymentsModule } from './payments.module';
import { PaymentsService } from './payments.service';
import { DATABASE_ENTITIES } from '../../config/database-entities';

@Global()
@Module({
  providers: [
    {
      provide: DataSource,
      useValue: {
        manager: {},
        entityMetadatas: [],
        options: { type: 'postgres' },
        getRepository: jest.fn(() => ({})),
      },
    },
    { provide: RedisService, useValue: { get: jest.fn() } },
  ],
  exports: [DataSource, RedisService],
})
class IsolatedDependencies {}

describe('PaymentsModule dependency wiring', () => {
  it('builds the complete TypeORM entity graph including financial relations', async () => {
    const source = new DataSource({
      type: 'postgres',
      entities: DATABASE_ENTITIES,
      synchronize: false,
    });
    await (source as any).buildMetadatas();
    expect(
      source
        .getMetadata('Payment')
        .relations.some((relation) => relation.propertyName === 'invoice'),
    ).toBe(true);
    expect(
      source
        .getMetadata('Invoice')
        .relations.some((relation) => relation.propertyName === 'prescription'),
    ).toBe(true);
    for (const property of ['createdByUser', 'updatedByUser']) {
      expect(
        source
          .getMetadata('Invoice')
          .relations.find((relation) => relation.propertyName === property)
          ?.inverseEntityMetadata.name,
      ).toBe('User');
      expect(
        source
          .getMetadata('Notification')
          .relations.find((relation) => relation.propertyName === property)
          ?.inverseEntityMetadata.name,
      ).toBe('User');
    }
  });
  it('resolves controllers, guards, provider and worker without production infrastructure', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        IsolatedDependencies,
        PaymentsModule,
        PharmacyModule,
        MedicinesModule,
        PrescriptionsModule,
        CommerceWorkflowModule,
      ],
    }).compile();
    expect(module.get(PaymentsService)).toBeDefined();
    await module.close();
  });
});
