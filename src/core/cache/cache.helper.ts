import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis-cache.service';

export interface CacheOptions {
  ttl?: number;
  namespace?: string;
}

@Injectable()
export class CacheHelper {
  private readonly logger = new Logger(CacheHelper.name);
  private readonly DEFAULT_TTL = 300; // 5 phút

  constructor(private readonly redis: RedisService) {}

  buildKey(key: string, namespace?: string): string {
    return namespace ? `${namespace}:${key}` : key;
  }

  async getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: CacheOptions = {},
  ): Promise<T> {
    const { ttl = this.DEFAULT_TTL, namespace } = options;
    const cacheKey = this.buildKey(key, namespace);

    try {
      const cached = await this.redis.get(cacheKey);
      if (cached !== null) {
        this.logger.debug(`Cache HIT: ${cacheKey}`);
        return JSON.parse(cached) as T;
      }
    } catch (err) {
      this.logger.warn(`Cache GET error on key "${cacheKey}": ${err}`);
    }

    this.logger.debug(`Cache MISS: ${cacheKey}`);
    const data = await fetcher();

    try {
      await this.redis.set(cacheKey, JSON.stringify(data), ttl);
    } catch (err) {
      this.logger.warn(`Cache SET error on key "${cacheKey}": ${err}`);
    }

    return data;
  }

  async get<T>(key: string, namespace?: string): Promise<T | null> {
    const cacheKey = this.buildKey(key, namespace);
    try {
      const raw = await this.redis.get(cacheKey);
      return raw !== null ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async set<T>(
    key: string,
    value: T,
    options: CacheOptions = {},
  ): Promise<void> {
    const { ttl = this.DEFAULT_TTL, namespace } = options;
    const cacheKey = this.buildKey(key, namespace);
    try {
      await this.redis.set(cacheKey, JSON.stringify(value), ttl);
    } catch (err) {
      this.logger.warn(`Cache SET error on key "${cacheKey}": ${err}`);
    }
  }

  async invalidate(key: string, namespace?: string): Promise<void> {
    const cacheKey = this.buildKey(key, namespace);
    await this.redis.del(cacheKey);
    this.logger.debug(`Cache INVALIDATED: ${cacheKey}`);
  }

  async invalidateNamespace(namespace: string): Promise<void> {
    const pattern = `${namespace}:*`;
    const keys = await this.redis.keys(pattern);
    if (keys.length > 0) {
      await this.redis.del(...keys);
      this.logger.debug(
        `Cache FLUSHED namespace "${namespace}": ${keys.length} key(s)`,
      );
    }
  }

  async invalidateMany(keys: string[], namespace?: string): Promise<void> {
    const resolvedKeys = keys.map((k) => this.buildKey(k, namespace));
    await this.redis.del(...resolvedKeys);
    this.logger.debug(`Cache INVALIDATED keys: [${resolvedKeys.join(', ')}]`);
  }

  wrap<TArgs extends unknown[], TReturn>(
    fn: (...args: TArgs) => Promise<TReturn>,
    keyBuilder: (...args: TArgs) => string,
    options: CacheOptions = {},
  ): (...args: TArgs) => Promise<TReturn> {
    return (...args: TArgs) =>
      this.getOrSet(keyBuilder(...args), () => fn(...args), options);
  }
}
