/**
 * Local Business Lead Generation Tool
 *
 * Main entry point — exposes the programmatic API for use as a library.
 * For CLI usage, use: tsx src/cli/index.ts
 */

export { searchAllSources, saveBusinesses, getBusinesses, getBusinessById } from './scrapers/index.js';
export { analyzeBusiness, getLatestScanForBusiness } from './analyzers/index.js';
export { scoreBusiness, getTopLeads } from './scoring/index.js';
export { generateAiSummary, batchGenerateAiSummaries } from './ai/index.js';
export { exportToCsv, exportToJson } from './export/index.js';
export { getDb, closeDb } from './db/index.js';
export { trackCost, getDailyCost, getTotalCost, getCostByService } from './db/cost-tracker.js';
export { getQueue } from './queue/index.js';
export { enqueueScrapeJob, registerScrapeHandler } from './queue/scrape-queue.js';
export { enqueueAnalysisJob, registerAnalysisHandler } from './queue/analysis-queue.js';
export { cacheGet, cacheSet, cacheDelete, cachePurgeExpired } from './cache/index.js';
export { logger } from './utils/logger.js';
export { config } from './config.js';

export type { BusinessData, SearchOptions } from './scrapers/base.js';
export type { FullAnalysisResult } from './analyzers/index.js';
export type { BusinessScore } from './scoring/index.js';
export type { AiSummaryResult } from './ai/index.js';
export type { ExportRecord } from './export/index.js';
export type { Job, JobHandler } from './queue/index.js';
export type { BusinessRow, ScanRow, ScoreRow, JobRow, CostTrackingRow } from './db/schema.js';
