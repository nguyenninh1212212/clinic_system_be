// src/core/redis/redis.module.ts
import { Global, Module } from '@nestjs/common';
import { createClient } from 'redis';
import { RedisService } from './redis-cache.service';
import { CacheHelper } from './cache.helper';

@Global()
@Module({
  providers: [
    {
      provide: 'REDIS_CLIENT',
      useFactory: async () => {
        const client = createClient({
          url: `${process.env.REDIS_TLS === 'true' ? 'rediss' : 'redis'}://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`,
        });

        client.on('error', (err) => {
          console.error('❌ Redis error:', err);
        });

        await client.connect();
        console.log('✅ Redis connected');
        return client;
      },
    },
    RedisService,
    CacheHelper,
  ],
  exports: [RedisService, CacheHelper, 'REDIS_CLIENT'],
})
export class RedisModule {}
