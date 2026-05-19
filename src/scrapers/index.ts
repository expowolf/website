import { v4 as uuidv4 } from 'uuid';
import { GoogleMapsScraper } from './google-maps.js';
import { YelpScraper } from './yelp.js';
import { BingMapsScraper } from './bing-maps.js';
import { type BusinessData, type SearchOptions } from './base.js';
import { getDb } from '../db/index.js';
import { deduplicateBusinesses } from '../utils/dedup.js';
import { logger } from '../utils/logger.js';
import type { BusinessRow } from '../db/schema.js';

const scrapers = [
  new GoogleMapsScraper(),
  new YelpScraper(),
  new BingMapsScraper(),
];

export async function searchAllSources(options: SearchOptions): Promise<BusinessData[]> {
  logger.info(`Searching all sources for ${options.category} in ${options.city}`);

  const allResults: BusinessData[] = [];

  for (const scraper of scrapers) {
    try {
      const results = await scraper.searchBusinesses(options);
      logger.info(`${scraper.name}: found ${results.length} businesses`);
      allResults.push(...results);
    } catch (err) {
      logger.error(`Scraper ${scraper.name} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const deduplicated = deduplicateBusinesses(allResults);
  logger.info(`After dedup: ${deduplicated.length} unique businesses (from ${allResults.length} total)`);

  return deduplicated;
}

export async function saveBusinesses(businesses: BusinessData[]): Promise<string[]> {
  const db = getDb();
  const ids: string[] = [];

  const upsert = db.prepare(`
    INSERT INTO businesses (id, name, website, phone, address, city, state, zip, category, source, rating, review_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(name, address) DO UPDATE SET
      website = COALESCE(excluded.website, website),
      phone = COALESCE(excluded.phone, phone),
      rating = COALESCE(excluded.rating, rating),
      review_count = COALESCE(excluded.review_count, review_count),
      updated_at = excluded.updated_at
    RETURNING id
  `);

  const insertMany = db.transaction((list: BusinessData[]) => {
    for (const b of list) {
      const now = Date.now();
      const id = uuidv4();
      const result = upsert.get(
        id,
        b.name,
        b.website ?? null,
        b.phone ?? null,
        b.address ?? null,
        b.city ?? null,
        b.state ?? null,
        b.zip ?? null,
        b.category ?? null,
        b.source,
        b.rating ?? null,
        b.review_count ?? null,
        now,
        now
      ) as { id: string } | undefined;

      if (result?.id) {
        ids.push(result.id);
      }
    }
  });

  insertMany(businesses);
  return ids;
}

export function getBusinessById(id: string): BusinessRow | null {
  const db = getDb();
  return db.prepare('SELECT * FROM businesses WHERE id = ?').get(id) as BusinessRow | null;
}

export function getBusinesses(options: {
  city?: string;
  category?: string;
  limit?: number;
  offset?: number;
}): BusinessRow[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (options.city) {
    conditions.push('LOWER(city) = LOWER(?)');
    params.push(options.city);
  }
  if (options.category) {
    conditions.push('LOWER(category) LIKE LOWER(?)');
    params.push(`%${options.category}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = options.limit ?? 100;
  const offset = options.offset ?? 0;

  return db
    .prepare(`SELECT * FROM businesses ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as BusinessRow[];
}
