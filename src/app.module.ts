import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DATABASE_ENTITIES } from './config/database-entities';
import { DataSource } from 'typeorm';

import { RedisModule } from './core/cache/redis-cache.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';

const logger = new Logger('Database');

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    RedisModule,
    UsersModule,
    AuthModule,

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

        synchronize:
          configService.get<string>('NODE_ENV') === 'development',

        ssl:
          configService.get<string>('DB_SSL') === 'true'
            ? { rejectUnauthorized: false }
            : false,

        logging: true,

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

        logger.log('Connected to DB Postgres');

        return dataSource;
      },
    }),
  ],

  controllers: [AppController],
  providers: [AppService],
})
export class AppModule { }