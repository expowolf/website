import type Database from 'better-sqlite3';
import { logger } from '../utils/logger.js';

interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS schema_versions (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 2,
    name: 'add_ai_summary_to_scores',
    up: (db) => {
      try {
        db.exec(`ALTER TABLE scores ADD COLUMN ai_summary TEXT;`);
      } catch {
        // Column may already exist
      }
    },
  },
  {
    version: 3,
    name: 'add_scan_metadata',
    up: (db) => {
      try {
        db.exec(`ALTER TABLE scans ADD COLUMN redirect_count INTEGER;`);
        db.exec(`ALTER TABLE scans ADD COLUMN final_url TEXT;`);
        db.exec(`ALTER TABLE scans ADD COLUMN load_time_ms INTEGER;`);
        db.exec(`ALTER TABLE scans ADD COLUMN word_count INTEGER;`);
      } catch {
        // Columns may already exist
      }
    },
  },
];

export function runMigrations(db: Database.Database): void {
  // Ensure schema_versions table exists
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_versions (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const getVersion = db.prepare('SELECT version FROM schema_versions WHERE version = ?');
  const insertVersion = db.prepare(
    'INSERT INTO schema_versions (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of migrations) {
    const existing = getVersion.get(migration.version);
    if (!existing) {
      logger.info(`Running migration ${migration.version}: ${migration.name}`);
      migration.up(db);
      insertVersion.run(migration.version, migration.name, Date.now());
      logger.info(`Migration ${migration.version} completed`);
    }
  }
}
