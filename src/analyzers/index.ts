import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import { detectWebsite } from './website-detector.js';
import { analyzeSeo } from './seo-analyzer.js';
import { analyzePerformance } from './performance-analyzer.js';
import { analyzeMobile } from './mobile-analyzer.js';
import { detectTechnologies } from './tech-detector.js';
import { analyzeSocial } from './social-analyzer.js';
import { getDb } from '../db/index.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';
import type { BusinessRow } from '../db/schema.js';

export interface FullAnalysisResult {
  scanId: string;
  businessId: string;
  hasWebsite: boolean;
  websiteUrl: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  hasSsl: boolean;
  redirectCount: number;
  loadTimeMs: number | null;
  isMobileFriendly: boolean;
  hasMetaDescription: boolean;
  hasOgTags: boolean;
  hasSchema: boolean;
  pageSpeedScore: number | null;
  techStack: Record<string, unknown>;
  socialProfiles: Array<{ platform: string; url: string }>;
  seoDetails: ReturnType<typeof analyzeSeo> | null;
  mobileDetails: ReturnType<typeof analyzeMobile> | null;
  techDetails: ReturnType<typeof detectTechnologies> | null;
  socialDetails: ReturnType<typeof analyzeSocial> | null;
  wordCount: number | null;
  error: string | null;
}

export async function analyzeBusiness(business: BusinessRow, scanType: 'quick' | 'deep' = 'quick'): Promise<FullAnalysisResult> {
  const scanId = uuidv4();
  const db = getDb();

  // Create scan record
  db.prepare(`
    INSERT INTO scans (id, business_id, scan_type, status, started_at)
    VALUES (?, ?, ?, 'running', ?)
  `).run(scanId, business.id, scanType, Date.now());

  const result: FullAnalysisResult = {
    scanId,
    businessId: business.id,
    hasWebsite: false,
    websiteUrl: business.website,
    finalUrl: null,
    httpStatus: null,
    hasSsl: false,
    redirectCount: 0,
    loadTimeMs: null,
    isMobileFriendly: false,
    hasMetaDescription: false,
    hasOgTags: false,
    hasSchema: false,
    pageSpeedScore: null,
    techStack: {},
    socialProfiles: [],
    seoDetails: null,
    mobileDetails: null,
    techDetails: null,
    socialDetails: null,
    wordCount: null,
    error: null,
  };

  try {
    // Step 1: Detect website
    const webResult = await detectWebsite(business.website);
    result.hasWebsite = webResult.hasWebsite && webResult.httpStatus !== null && webResult.httpStatus < 400;
    result.finalUrl = webResult.finalUrl;
    result.httpStatus = webResult.httpStatus;
    result.hasSsl = webResult.hasSsl;
    result.redirectCount = webResult.redirectCount;
    result.loadTimeMs = webResult.loadTimeMs;

    if (!result.hasWebsite || !result.finalUrl) {
      // No working website - save and return
      saveScanResult(scanId, result);
      return result;
    }

    // Step 2: Fetch HTML for analysis
    const urlToFetch = result.finalUrl;
    let html = '';
    let responseHeaders: Record<string, string> = {};

    try {
      const response = await axios.get(urlToFetch, {
        timeout: config.requestTimeoutMs,
        maxRedirects: 5,
        validateStatus: () => true,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      });
      html = typeof response.data === 'string' ? response.data : String(response.data);
      responseHeaders = response.headers as Record<string, string>;
    } catch (err) {
      logger.warn(`Failed to fetch HTML for ${urlToFetch}: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (html) {
      // Step 3: SEO Analysis
      const seo = analyzeSeo(html, urlToFetch);
      result.seoDetails = seo;
      result.hasMetaDescription = seo.hasMetaDescription;
      result.hasOgTags = seo.hasOgTags;
      result.hasSchema = seo.hasSchemaMarkup;
      result.wordCount = seo.wordCount;

      // Step 4: Mobile Analysis
      const mobile = analyzeMobile(html);
      result.mobileDetails = mobile;
      result.isMobileFriendly = mobile.estimatedMobileFriendly;

      // Step 5: Tech Detection
      const tech = detectTechnologies(html, responseHeaders);
      result.techDetails = tech;
      result.techStack = {
        cms: tech.cms,
        framework: tech.framework,
        technologies: tech.technologies,
        isOutdated: tech.isOutdated,
        outdatedReasons: tech.outdatedReasons,
      };

      // Step 6: Social Analysis
      const social = analyzeSocial(html);
      result.socialDetails = social;
      result.socialProfiles = social.profiles;
    }

    // Step 7: Performance (only in deep scan or if quick allows)
    if (scanType === 'deep' && result.finalUrl) {
      const perf = await analyzePerformance(result.finalUrl);
      result.pageSpeedScore = perf.pageSpeedScore;
    }

    saveScanResult(scanId, result);
    return result;
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    logger.error(`Analysis failed for business ${business.id}: ${result.error}`);
    saveScanResult(scanId, result);
    return result;
  }
}

function saveScanResult(scanId: string, result: FullAnalysisResult): void {
  const db = getDb();

  try {
    db.prepare(`
      UPDATE scans SET
        status = ?,
        completed_at = ?,
        has_website = ?,
        website_status = ?,
        has_ssl = ?,
        is_mobile_friendly = ?,
        has_meta_description = ?,
        has_og_tags = ?,
        has_schema = ?,
        page_speed_score = ?,
        tech_stack = ?,
        social_profiles = ?,
        raw_html_snippet = ?,
        error = ?
      WHERE id = ?
    `).run(
      result.error ? 'failed' : 'done',
      Date.now(),
      result.hasWebsite ? 1 : 0,
      result.httpStatus,
      result.hasSsl ? 1 : 0,
      result.isMobileFriendly ? 1 : 0,
      result.hasMetaDescription ? 1 : 0,
      result.hasOgTags ? 1 : 0,
      result.hasSchema ? 1 : 0,
      result.pageSpeedScore,
      JSON.stringify(result.techStack),
      JSON.stringify(result.socialProfiles),
      null,
      result.error,
      scanId
    );
  } catch (err) {
    logger.error(`Failed to save scan result: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function getLatestScanForBusiness(businessId: string) {
  const db = getDb();
  return db
    .prepare('SELECT * FROM scans WHERE business_id = ? ORDER BY started_at DESC LIMIT 1')
    .get(businessId);
}
