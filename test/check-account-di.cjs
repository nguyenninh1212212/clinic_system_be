// Run via: node -r ts-node/register -r tsconfig-paths/register test/check-account-di.cjs
// Compiles the real Nest module graph without connecting to PostgreSQL, Redis, RabbitMQ or OAuth providers.
require('reflect-metadata');
const { Global, Module } = require('@nestjs/common');
const { ConfigModule } = require('@nestjs/config');
const { Test } = require('@nestjs/testing');
const { DataSource } = require('typeorm');
const { DATABASE_ENTITIES } = require('../src/config/database-entities');
const { RedisService } = require('../src/core/cache/redis-cache.service');
const { CacheHelper } = require('../src/core/cache/cache.helper');
const { RabbitMQService } = require('../src/core/rabbitmq/rabbitmq.service');
const { IdentityModule } = require('../src/core/identity/identity.module');
const { AuthModule } = require('../src/modules/auth/auth.module');
const { PatientAccountsModule } = require('../src/modules/patient_accounts/patient-accounts.module');
const { PatientsModule } = require('../src/modules/patients/patients.module');
const { AppointmentsModule } = require('../src/modules/appointments/appointments.module');
const { NotificationsModule } = require('../src/modules/notifications/notifications.module');
const { CommerceWorkflowModule } = require('../src/modules/commerce/commerce-workflow/commerce-workflow.module');
const { PharmacyModule } = require('../src/modules/pharmacy/pharmacy.module');
const { MedicinesModule } = require('../src/modules/medicines/medicines.module');
const { PrescriptionsModule } = require('../src/modules/prescriptions/prescriptions.module');
const { PermissionModule } = require('../src/modules/permissions/permissions.module');
const { PositionsModule } = require('../src/modules/positions/positions.module');
const { StockTransactionsModule } = require('../src/modules/stock_transactions/stock_transactions.module');
const { TriageResultsModule } = require('../src/modules/triage_results/triage_results.module');
const { PatientAccountsService } = require('../src/modules/patient_accounts/patient-accounts.service');
const { AuthService } = require('../src/modules/auth/auth.service');
(async () => {
 const source = new DataSource({type:'postgres',entities:DATABASE_ENTITIES,synchronize:false});
 await source.buildMetadatas();
 class TestInfrastructure {}
 Global()(TestInfrastructure);
 Module({providers:[{provide:DataSource,useValue:source},{provide:RedisService,useValue:{}},{provide:CacheHelper,useValue:{}}],exports:[DataSource,RedisService,CacheHelper]})(TestInfrastructure);
 const module = await Test.createTestingModule({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true}),TestInfrastructure,IdentityModule,AuthModule,PatientAccountsModule,PatientsModule,AppointmentsModule,NotificationsModule,CommerceWorkflowModule,PharmacyModule,MedicinesModule,PrescriptionsModule,PermissionModule,PositionsModule,StockTransactionsModule,TriageResultsModule]})
 .overrideProvider(RabbitMQService).useValue({emit(){},emitWithDelay(){}}).compile();
 if (!module.get(PatientAccountsService) || !module.get(AuthService)) throw new Error('Missing authentication service');
 console.log(`Nest dependency graph OK; ${source.entityMetadatas.length} entities, staff/patient authentication and all clinical/commerce modules resolved.`);
 await module.close();
})().catch(error=>{ console.error(error); process.exitCode=1; });
