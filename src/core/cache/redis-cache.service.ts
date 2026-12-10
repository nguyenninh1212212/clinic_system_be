// src/core/redis/redis.service.ts
import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { RedisClientType } from 'redis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(
    @Inject('REDIS_CLIENT') private readonly client: RedisClientType,
  ) {}

  async onModuleDestroy() {
    await this.client.disconnect();
    this.logger.log('Redis disconnected');
  }

  getStrict(key: string): Promise<string | null> {
    return this.client.get(key);
  }
  async setStrict(key: string, value: string, ttl: number): Promise<void> {
    await this.client.set(key, value, { EX: ttl });
  }
  async setIfAbsentStrict(key: string, value: string, ttl: number): Promise<boolean> {
    return (await this.client.set(key, value, { EX: ttl, NX: true })) === 'OK';
  }
  async delStrict(key: string): Promise<void> {
    await this.client.del(key);
  }
  async zAddStrict(key: string, score: number, value: string): Promise<void> {
    await this.client.zAdd(key, { score, value });
  }
  zRangeStrict(key: string, start: number, stop: number): Promise<string[]> {
    return this.client.zRange(key, start, stop, { REV: true });
  }
  async zRemStrict(key: string, ...values: string[]): Promise<void> {
    if (values.length) await this.client.zRem(key, values);
  }
  async zRemRangeByScoreStrict(
    key: string,
    min: number,
    max: number,
  ): Promise<void> {
    await this.client.zRemRangeByScore(key, min, max);
  }
  async expireStrict(key: string, ttl: number): Promise<void> {
    await this.client.expire(key, ttl);
  }
  /** Atomically replace a value only if it is unchanged; null consumes it. */
  async compareAndSetStrict(
    key: string,
    expected: string,
    replacement: string | null,
  ): Promise<boolean> {
    return (
      Number(
        await this.client.eval(
          "local v=redis.call('GET',KEYS[1]); if not v or v~=ARGV[1] then return 0 end; if ARGV[2]=='' then redis.call('DEL',KEYS[1]) else redis.call('SET',KEYS[1],ARGV[2],'KEEPTTL') end; return 1",
          { keys: [key], arguments: [expected, replacement ?? ''] },
        ),
      ) === 1
    );
  }
  async deleteSessionIfMatches(key: string, sessionId: string): Promise<void> {
    await this.client.eval(
      "local v=redis.call('GET',KEYS[1]); if v and cjson.decode(v).sessionId==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
      { keys: [key], arguments: [sessionId] },
    );
  }
  async incrementWithExpiry(key: string, ttl: number): Promise<number> {
    return Number(
      await this.client.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end return n",
        { keys: [key], arguments: [String(ttl)] },
      ),
    );
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch (err) {
      this.logger.error(`Redis GET error: ${key}`, err);
      return null;
    }
  }
  async getTTL(key: string): Promise<number> {
    return await this.client.ttl(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds) {
        await this.client.set(key, value, { EX: ttlSeconds });
      } else {
        await this.client.set(key, value);
      }
    } catch (err) {
      this.logger.error(`Redis SET error: ${key}`, err);
    }
  }

  async del(...keys: string[]): Promise<void> {
    try {
      if (keys.length > 0) {
        await this.client.del(keys);
      }
    } catch (err) {
      this.logger.error(`Redis DEL error: ${keys.join(', ')}`, err);
    }
  }

  async keys(pattern: string): Promise<string[]> {
    try {
      return await this.client.keys(pattern);
    } catch (err) {
      this.logger.error(`Redis KEYS error: ${pattern}`, err);
      return [];
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      const res = await this.client.exists(key);
      return res === 1;
    } catch (err) {
      this.logger.error(`Redis EXISTS error: ${key}`, err);
      return false;
    }
  }

  async publish(channel: string, message: string) {
    try {
      await this.client.publish(channel, message);
    } catch (err) {
      this.logger.error(`Redis PUBLISH error: ${channel}`, err);
    }
  }

  async subscribe(channel: string, handler: (message: string) => void) {
    try {
      await this.client.subscribe(channel, handler);
      this.logger.log(`Subscribed to channel: ${channel}`);
    } catch (err) {
      this.logger.error(`Redis SUBSCRIBE error: ${channel}`, err);
    }
  }

  async unsubscribe(channel: string) {
    try {
      await this.client.unsubscribe(channel);
      this.logger.log(`Unsubscribed from channel: ${channel}`);
    } catch (err) {
      this.logger.error(`Redis UNSUBSCRIBE error: ${channel}`, err);
    }
  }
}
