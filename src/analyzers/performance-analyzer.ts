import axios from 'axios';
import { trackCost } from '../db/cost-tracker.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';

export interface PerformanceResult {
  pageSpeedScore: number | null;
  mobileScore: number | null;
  firstContentfulPaint: number | null;
  largestContentfulPaint: number | null;
  totalBlockingTime: number | null;
  cumulativeLayoutShift: number | null;
  timeToInteractive: number | null;
  source: 'pagespeed_api' | 'estimated';
}

interface PageSpeedApiResponse {
  lighthouseResult?: {
    categories?: {
      performance?: { score: number };
    };
    audits?: Record<string, {
      numericValue?: number;
      displayValue?: string;
    }>;
  };
}

export async function analyzePerformance(url: string): Promise<PerformanceResult> {
  // Try PageSpeed API if key is available
  if (config.pageSpeedApiKey) {
    try {
      const result = await fetchPageSpeedData(url);
      if (result) return result;
    } catch (err) {
      logger.warn(`PageSpeed API failed for ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Free tier: try without API key (limited)
  try {
    const result = await fetchPageSpeedData(url, false);
    if (result) return result;
  } catch {
    // Fall through to estimation
  }

  // Return null scores if we can't measure
  return {
    pageSpeedScore: null,
    mobileScore: null,
    firstContentfulPaint: null,
    largestContentfulPaint: null,
    totalBlockingTime: null,
    cumulativeLayoutShift: null,
    timeToInteractive: null,
    source: 'estimated',
  };
}

async function fetchPageSpeedData(url: string, useKey = true): Promise<PerformanceResult | null> {
  const params: Record<string, string> = {
    url,
    strategy: 'mobile',
    category: 'performance',
  };

  if (useKey && config.pageSpeedApiKey) {
    params['key'] = config.pageSpeedApiKey;
  }

  const response = await axios.get<PageSpeedApiResponse>(
    'https://www.googleapis.com/pagespeedonline/v5/runPagespeed',
    { params, timeout: 30000 }
  );

  // PageSpeed API is free
  await trackCost({
    service: 'pagespeed',
    operation: 'analyze',
    cost_usd: 0,
  });

  const lh = response.data.lighthouseResult;
  if (!lh) return null;

  const score = lh.categories?.performance?.score;
  const audits = lh.audits ?? {};

  return {
    pageSpeedScore: score != null ? Math.round(score * 100) : null,
    mobileScore: score != null ? Math.round(score * 100) : null,
    firstContentfulPaint: audits['first-contentful-paint']?.numericValue ?? null,
    largestContentfulPaint: audits['largest-contentful-paint']?.numericValue ?? null,
    totalBlockingTime: audits['total-blocking-time']?.numericValue ?? null,
    cumulativeLayoutShift: audits['cumulative-layout-shift']?.numericValue ?? null,
    timeToInteractive: audits['interactive']?.numericValue ?? null,
    source: 'pagespeed_api',
  };
}
