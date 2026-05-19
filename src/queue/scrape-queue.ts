import { getQueue } from './index.js';
import { searchAllSources, saveBusinesses } from '../scrapers/index.js';
import { logger } from '../utils/logger.js';
import type { SearchOptions } from '../scrapers/base.js';

export const SCRAPE_JOB_TYPE = 'scrape_businesses';

export interface ScrapeJobPayload extends SearchOptions {
  requestId?: string;
}

export function registerScrapeHandler(): void {
  const queue = getQueue();

  queue.registerHandler<ScrapeJobPayload>(SCRAPE_JOB_TYPE, async (job) => {
    const { city, state, category, limit } = job.payload;
    logger.info(`Scraping ${category} in ${city}${state ? `, ${state}` : ''} (limit=${limit ?? 20})`);

    const businesses = await searchAllSources({ city, state, category, limit });
    const ids = await saveBusinesses(businesses);

    logger.info(`Saved ${ids.length} businesses for ${category} in ${city}`);
  });
}

export function enqueueScrapeJob(options: ScrapeJobPayload, priority = 0): string {
  const queue = getQueue();
  return queue.enqueue(SCRAPE_JOB_TYPE, options, { priority, maxAttempts: 3 });
}
