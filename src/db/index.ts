import BetterSqlite3 from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { SCHEMA_SQL } from './schema.js';
import { runMigrations } from './migrations.js';
import config from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let _db: BetterSqlite3.Database | null = null;

export function getDb(): BetterSqlite3.Database {
  if (_db) return _db;

  const dbPath = path.isAbsolute(config.dbPath)
    ? config.dbPath
    : path.join(__dirname, '..', '..', config.dbPath);

  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  _db = new BetterSqlite3(dbPath);

  // Performance pragmas
  _db.pragma('journal_mode = WAL');
  _db.pragma('synchronous = NORMAL');
  _db.pragma('cache_size = 10000');
  _db.pragma('foreign_keys = ON');

  // Initialize schema
  _db.exec(SCHEMA_SQL);

  // Run migrations
  runMigrations(_db);

  return _db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

export type Db = BetterSqlite3.Database;
