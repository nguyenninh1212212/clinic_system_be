import { Logger, Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DATABASE_ENTITIES } from './config/database-entities';
import { DataSource } from 'typeorm';
const logger = new Logger('Database');

@Module({
  imports: [  TypeOrmModule.forRootAsync({
      useFactory: () => ({
        type: 'postgres',
        host: process.env.DB_HOST,
        port: process.env.DB_PORT as unknown as number,
        username: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_DATABASE,
        autoLoadEntities: true,
        timezone: 'Z',
        synchronize: process.env.NODE_ENV === 'development' ? true : false,
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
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
        logger.log(`Connected to DB Postgres`);
        return dataSource;
      },
    }),],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
