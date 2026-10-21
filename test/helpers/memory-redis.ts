/** Test double for authentication Redis primitives; never used by application modules. */
export class MemoryRedis {
  readonly data = new Map<string, string>();
  getStrict(key: string) { return Promise.resolve(this.data.get(key) ?? null); }
  setStrict(key: string, value: string, _ttl: number) { this.data.set(key, value); return Promise.resolve(); }
  delStrict(key: string) { this.data.delete(key); return Promise.resolve(); }
  deleteSessionIfMatches(key: string, sessionId: string) {
    const value = this.data.get(key);
    if (value && (JSON.parse(value) as { sessionId: string }).sessionId === sessionId) this.data.delete(key);
    return Promise.resolve();
  }
  incrementWithExpiry(key: string, _ttl: number) {
    const count = Number(this.data.get(key) ?? '0') + 1;
    this.data.set(key, String(count));
    return Promise.resolve(count);
  }
}
