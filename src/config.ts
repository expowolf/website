import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({ path: path.join(__dirname, '..', '.env') });

export interface Config {
  // API Keys
  googlePlacesApiKey: string;
  serpApiKey: string;
  yelpApiKey: string;
  anthropicApiKey: string;
  pageSpeedApiKey: string;

  // Database
  dbPath: string;

  // Rate limiting
  scraperRateLimit: number;
  analyzerRateLimit: number;

  // Concurrency
  maxScrapeConcurrency: number;
  maxAnalysisConcurrency: number;

  // Budget
  dailyBudgetUsd: number;
  alertThresholdUsd: number;

  // AI
  aiScoreThreshold: number;
  useAiAnalysis: boolean;

  // Cache
  cacheTtlDays: number;

  // Logging
  logLevel: string;
  logFile: string;

  // HTTP
  requestTimeoutMs: number;
  maxRetries: number;
}

function getEnv(key: string, defaultValue?: string): string {
  const value = process.env[key] ?? defaultValue;
  if (value === undefined) {
    throw new Error(`Required environment variable ${key} is not set`);
  }
  return value;
}

function getEnvNumber(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (value === undefined) return defaultValue;
  const num = parseFloat(value);
  if (isNaN(num)) throw new Error(`Environment variable ${key} must be a number`);
  return num;
}

function getEnvBool(key: string, defaultValue: boolean): boolean {
  const value = process.env[key];
  if (value === undefined) return defaultValue;
  return value.toLowerCase() === 'true' || value === '1';
}

const dataDir = path.join(__dirname, '..', 'data');
const logsDir = path.join(__dirname, '..', 'logs');

export const config: Config = {
  googlePlacesApiKey: getEnv('GOOGLE_PLACES_API_KEY', ''),
  serpApiKey: getEnv('SERPAPI_KEY', ''),
  yelpApiKey: getEnv('YELP_API_KEY', ''),
  anthropicApiKey: getEnv('ANTHROPIC_API_KEY', ''),
  pageSpeedApiKey: getEnv('PAGESPEED_API_KEY', ''),

  dbPath: getEnv('DB_PATH', path.join(dataDir, 'leads.db')),

  scraperRateLimit: getEnvNumber('SCRAPER_RATE_LIMIT', 2),
  analyzerRateLimit: getEnvNumber('ANALYZER_RATE_LIMIT', 5),

  maxScrapeConcurrency: getEnvNumber('MAX_SCRAPE_CONCURRENCY', 5),
  maxAnalysisConcurrency: getEnvNumber('MAX_ANALYSIS_CONCURRENCY', 3),

  dailyBudgetUsd: getEnvNumber('DAILY_BUDGET_USD', 10.0),
  alertThresholdUsd: getEnvNumber('ALERT_THRESHOLD_USD', 8.0),

  aiScoreThreshold: getEnvNumber('AI_SCORE_THRESHOLD', 60),
  useAiAnalysis: getEnvBool('USE_AI_ANALYSIS', true),

  cacheTtlDays: getEnvNumber('CACHE_TTL_DAYS', 7),

  logLevel: getEnv('LOG_LEVEL', 'info'),
  logFile: getEnv('LOG_FILE', path.join(logsDir, 'app.log')),

  requestTimeoutMs: getEnvNumber('REQUEST_TIMEOUT_MS', 10000),
  maxRetries: getEnvNumber('MAX_RETRIES', 3),
};

export default config;
