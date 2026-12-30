export class MySqlRateLimitStore {
  constructor(pool, prefix) {
    this.pool = pool;
    this.prefix = prefix;
    this.windowMs = 60_000;
    this.operations = 0;
    this.localKeys = false;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  key(key) {
    return `${this.prefix}:${key}`;
  }

  async increment(key) {
    const now = Date.now();
    const resetAt = now + this.windowMs;
    const storageKey = this.key(key);
    await this.pool.execute(
      `INSERT INTO request_rate_limits (rate_key, hits, reset_at_ms) VALUES (?, 1, ?)
       ON DUPLICATE KEY UPDATE
         hits = IF(reset_at_ms <= ?, 1, hits + 1),
         reset_at_ms = IF(reset_at_ms <= ?, ?, reset_at_ms)`,
      [storageKey, resetAt, now, now, resetAt],
    );
    const [[row]] = await this.pool.execute(
      "SELECT hits, reset_at_ms FROM request_rate_limits WHERE rate_key = ?",
      [storageKey],
    );
    if (!row) throw new Error("The shared rate-limit counter could not be read after incrementing.");

    this.operations += 1;
    if (this.operations % 500 === 0) {
      await this.pool.execute("DELETE FROM request_rate_limits WHERE reset_at_ms <= ?", [now]);
    }

    return { totalHits: Number(row.hits), resetTime: new Date(Number(row.reset_at_ms)) };
  }

  async decrement(key) {
    await this.pool.execute(
      "UPDATE request_rate_limits SET hits = GREATEST(hits - 1, 0) WHERE rate_key = ?",
      [this.key(key)],
    );
  }

  async resetKey(key) {
    await this.pool.execute("DELETE FROM request_rate_limits WHERE rate_key = ?", [this.key(key)]);
  }

  async resetAll() {
    await this.pool.execute(
      "DELETE FROM request_rate_limits WHERE rate_key LIKE CONCAT(?, ':%')",
      [this.prefix],
    );
  }
}
