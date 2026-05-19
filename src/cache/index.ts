import { getDb } from '../db/index.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';

interface CacheEntry {
  key: string;
  value: string;
  created_at: number;
  ttl_ms: number;
}

// Initialize cache table
function ensureCacheTable(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS cache (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      ttl_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cache_created_at ON cache(created_at);
  `);
}

let cacheInitialized = false;

function initCache(): void {
  if (!cacheInitialized) {
    ensureCacheTable();
    cacheInitialized = true;
  }
}

export function cacheGet<T>(key: string): T | null {
  try {
    initCache();
    const db = getDb();
    const row = db
      .prepare('SELECT value, created_at, ttl_ms FROM cache WHERE key = ?')
      .get(key) as CacheEntry | undefined;

    if (!row) return null;

    const age = Date.now() - row.created_at;
    if (age > row.ttl_ms) {
      db.prepare('DELETE FROM cache WHERE key = ?').run(key);
      return null;
    }

    return JSON.parse(row.value) as T;
  } catch (err) {
    logger.warn(`Cache get error for key ${key}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

export function cacheSet<T>(key: string, value: T, ttlDays?: number): void {
  try {
    initCache();
    const db = getDb();
    const ttlMs = (ttlDays ?? config.cacheTtlDays) * 24 * 60 * 60 * 1000;

    db.prepare(
      'INSERT OR REPLACE INTO cache (key, value, created_at, ttl_ms) VALUES (?, ?, ?, ?)'
    ).run(key, JSON.stringify(value), Date.now(), ttlMs);
  } catch (err) {
    logger.warn(`Cache set error for key ${key}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function cacheDelete(key: string): void {
  try {
    initCache();
    const db = getDb();
    db.prepare('DELETE FROM cache WHERE key = ?').run(key);
  } catch (err) {
    logger.warn(`Cache delete error for key ${key}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function cachePurgeExpired(): number {
  try {
    initCache();
    const db = getDb();
    const result = db
      .prepare('DELETE FROM cache WHERE (? - created_at) > ttl_ms')
      .run(Date.now());
    return result.changes;
  } catch (err) {
    logger.warn(`Cache purge error: ${err instanceof Error ? err.message : String(err)}`);
    return 0;
  }
}

export function makeCacheKey(...parts: string[]): string {
  return parts.join(':').replace(/[^a-zA-Z0-9:_-]/g, '_');
}
