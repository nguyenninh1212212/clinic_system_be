import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis-cache.service';

export interface CacheOptions {
  /** Time-to-live in seconds. Default: 300 (5 phút) */
  ttl?: number;
  /** Namespace prefix để nhóm các key liên quan. VD: 'patients', 'doctors' */
  namespace?: string;
}

/**
 * Generic Cache Helper – dùng chung cho tất cả service.
 *
 * Pattern: Cache-Aside (Lazy Loading)
 * 1. Đọc cache → có thì trả về ngay.
 * 2. Không có → gọi DB → ghi vào cache → trả về.
 *
 * @example
 * // Inject vào service
 * constructor(private readonly cache: CacheHelper) {}
 *
 * // Dùng getOrSet
 * const data = await this.cache.getOrSet(
 *   'list:page1',
 *   () => this.patientRepo.findAndCount({ ... }),
 *   { ttl: 60, namespace: 'patients' },
 * );
 *
 * // Invalidate sau khi create/update/delete
 * await this.cache.invalidateNamespace('patients');
 */
@Injectable()
export class CacheHelper {
  private readonly logger = new Logger(CacheHelper.name);
  private readonly DEFAULT_TTL = 300; // 5 phút

  constructor(private readonly redis: RedisService) {}

  // ─────────────────────────────────────────────────────────────────────────
  // Key builder
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Tạo cache key chuẩn: `[namespace:]<key>`
   */
  buildKey(key: string, namespace?: string): string {
    return namespace ? `${namespace}:${key}` : key;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Core: Get or Set (Cache-Aside)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Lấy giá trị từ cache. Nếu chưa có, gọi `fetcher()` để lấy dữ liệu thực,
   * lưu vào cache rồi trả về.
   *
   * @param key     Cache key (không cần kèm namespace)
   * @param fetcher Hàm async lấy dữ liệu từ DB / service
   * @param options ttl (giây), namespace
   */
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
      // Redis lỗi → fallthrough, không crash service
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

  // ─────────────────────────────────────────────────────────────────────────
  // Get / Set thủ công
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Đọc thủ công – trả về `null` nếu không có.
   */
  async get<T>(key: string, namespace?: string): Promise<T | null> {
    const cacheKey = this.buildKey(key, namespace);
    try {
      const raw = await this.redis.get(cacheKey);
      return raw !== null ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  /**
   * Ghi thủ công vào cache.
   */
  async set<T>(key: string, value: T, options: CacheOptions = {}): Promise<void> {
    const { ttl = this.DEFAULT_TTL, namespace } = options;
    const cacheKey = this.buildKey(key, namespace);
    try {
      await this.redis.set(cacheKey, JSON.stringify(value), ttl);
    } catch (err) {
      this.logger.warn(`Cache SET error on key "${cacheKey}": ${err}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Invalidation
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Xóa một key cụ thể.
   */
  async invalidate(key: string, namespace?: string): Promise<void> {
    const cacheKey = this.buildKey(key, namespace);
    await this.redis.del(cacheKey);
    this.logger.debug(`Cache INVALIDATED: ${cacheKey}`);
  }

  /**
   * Xóa tất cả key thuộc namespace (pattern: `namespace:*`).
   * Dùng sau create / update / delete để flush cache của cả module đó.
   *
   * @example
   * await this.cache.invalidateNamespace('patients');
   * // → xóa patients:list:*, patients:detail:*, ...
   */
  async invalidateNamespace(namespace: string): Promise<void> {
    const pattern = `${namespace}:*`;
    const keys = await this.redis.keys(pattern);
    if (keys.length > 0) {
      await this.redis.del(...keys);
      this.logger.debug(`Cache FLUSHED namespace "${namespace}": ${keys.length} key(s)`);
    }
  }

  /**
   * Xóa nhiều key cùng lúc.
   */
  async invalidateMany(keys: string[], namespace?: string): Promise<void> {
    const resolvedKeys = keys.map((k) => this.buildKey(k, namespace));
    await this.redis.del(...resolvedKeys);
    this.logger.debug(`Cache INVALIDATED keys: [${resolvedKeys.join(', ')}]`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Utility: Wrap async function
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Bọc một hàm async bằng cache. Tự động tạo key từ tham số.
   *
   * @example
   * const findPatient = this.cache.wrap(
   *   (id: string) => this.patientRepo.findOne({ where: { id } }),
   *   (id) => `detail:${id}`,
   *   { ttl: 120, namespace: 'patients' },
   * );
   * const patient = await findPatient('uuid-abc');
   */
  wrap<TArgs extends unknown[], TReturn>(
    fn: (...args: TArgs) => Promise<TReturn>,
    keyBuilder: (...args: TArgs) => string,
    options: CacheOptions = {},
  ): (...args: TArgs) => Promise<TReturn> {
    return (...args: TArgs) =>
      this.getOrSet(keyBuilder(...args), () => fn(...args), options);
  }
}
