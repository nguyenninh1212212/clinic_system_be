import { AiChatModule } from './modules/ai-chat/ai-chat.module';
import { IdentityModule } from './core/identity/identity.module';
import { Logger, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DATABASE_ENTITIES } from './config/database-entities';
import { DataSource } from 'typeorm';
import { RequestContextModule } from 'nestjs-request-context';

import { RedisModule } from './core/cache/redis-cache.module';
import { PatientAccountsModule } from './modules/patient_accounts/patient-accounts.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { PositionsModule } from './modules/positions/positions.module';
import { PermissionModule } from './modules/permissions/permissions.module';

// Clinic modules
import { PatientsModule } from './modules/patients/patients.module';
import { SpecialtiesModule } from './modules/specialties/specialties.module';
import { DoctorsModule } from './modules/doctors/doctors.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { TriageResultsModule } from './modules/triage_results/triage_results.module';
import { ExaminationsModule } from './modules/examinations/examinations.module';
import { PrescriptionsModule } from './modules/prescriptions/prescriptions.module';
import { PrescriptionItemsModule } from './modules/prescription_items/prescription_items.module';
import { MedicinesModule } from './modules/medicines/medicines.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { StockTransactionsModule } from './modules/stock_transactions/stock_transactions.module';
import { AuditLogsModule } from './modules/audit_logs/audit_logs.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { UserPatientAccessModule } from './modules/user_patient_access/user-patient-access.module';
import { PharmacyModule } from './modules/pharmacy/pharmacy.module';
import { CommerceWorkflowModule } from './modules/commerce/commerce-workflow/commerce-workflow.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { CurrentUserInterceptor } from './core/interceptors/current-user.interceptor';
import { AuditLogInterceptor } from './core/interceptors/audit-log.interceptor';
import { BaseEntitySubscriber } from './core/base/base.entity.subscriber';
import { CloudinaryModule } from './modules/cloudinary/cloudinary.module';
import { OperationsInsightsModule } from './modules/operations-insights/operations-insights.module';

const logger = new Logger('Database');

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: `.env.${process.env.NODE_ENV}`,
    }),
    RequestContextModule,
    RedisModule,
    IdentityModule,
    AiChatModule,
    PaymentsModule,
    PharmacyModule,
    CommerceWorkflowModule,

    // Auth & Core
    UsersModule,
    AuthModule,
    PatientAccountsModule,
    PositionsModule,
    PermissionModule,
    NotificationsModule,
    InvoicesModule,
    // Clinic
    PatientsModule,
    SpecialtiesModule,
    DoctorsModule,
    AppointmentsModule,
    TriageResultsModule,
    ExaminationsModule,
    PrescriptionsModule,
    PrescriptionItemsModule,
    MedicinesModule,
    InventoryModule,
    StockTransactionsModule,
    AuditLogsModule,
    UserPatientAccessModule,
    CloudinaryModule,
    OperationsInsightsModule,

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => ({
        type: 'postgres',

        host: configService.get<string>('DB_HOST'),
        port: configService.get<number>('DB_PORT') || 5432,
        username: configService.get<string>('DB_USERNAME'),
        password: configService.get<string>('DB_PASSWORD'),
        database: configService.get<string>('DB_DATABASE'),

        autoLoadEntities: true,
        timezone: 'Z',

        synchronize: process.env.NODE_ENV === 'production' ? false : true,
        migrationsRun: false,
        ssl:
          process.env.DB_SSL === 'true'
            ? { rejectUnauthorized: false }
            : false,

        logging: false,

        entities: DATABASE_ENTITIES,

        extra: {
          max: 5,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 15000,
        },

        retryAttempts: 5,
        retryDelay: 3000,
      }),

      dataSourceFactory: async (options) => {
        if (!options) {
          throw new Error('DataSource options are undefined');
        }

        const dataSource = await new DataSource(options).initialize();
        new BaseEntitySubscriber(dataSource);

        logger.log('Connected to DB Postgres');

        return dataSource;
      },
    }),
  ],

  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: CurrentUserInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditLogInterceptor,
    },
  ],
})
export class AppModule {}
