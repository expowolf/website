import { v4 as uuidv4 } from 'uuid';
import { calculateOpportunity } from './opportunity-calculator.js';
import { getDb } from '../db/index.js';
import { logger } from '../utils/logger.js';
import type { FullAnalysisResult } from '../analyzers/index.js';
import type { BusinessRow, ScoreRow } from '../db/schema.js';

export interface BusinessScore {
  id: string;
  businessId: string;
  overallScore: number;
  websiteScore: number;
  seoScore: number;
  mobileScore: number;
  socialScore: number;
  opportunityScore: number;
  legitimacyScore: number;
  reasons: string[];
  outreachAngle: string;
  estimatedValue: string;
  priority: 'hot' | 'warm' | 'cold';
  scoredAt: number;
}

export function scoreBusiness(
  business: BusinessRow,
  analysis: FullAnalysisResult
): BusinessScore {
  // ─── Website Score (0-100) ────────────────────────────────────────────────
  let websiteScore = 0;
  if (!analysis.hasWebsite) {
    websiteScore = 0;
  } else if (analysis.httpStatus && analysis.httpStatus >= 400) {
    websiteScore = 5;
  } else {
    websiteScore = 50; // baseline for working site
    if (analysis.hasSsl) websiteScore += 15;
    if (analysis.redirectCount <= 1) websiteScore += 5;
    if (analysis.loadTimeMs !== null && analysis.loadTimeMs < 2000) websiteScore += 10;
    else if (analysis.loadTimeMs !== null && analysis.loadTimeMs < 4000) websiteScore += 5;
    if (!analysis.techDetails?.isOutdated) websiteScore += 20;
    websiteScore = Math.min(100, websiteScore);
  }

  // ─── SEO Score (0-100) ────────────────────────────────────────────────────
  let seoScore = 0;
  if (analysis.hasWebsite && analysis.seoDetails) {
    const seo = analysis.seoDetails;
    if (seo.title && seo.titleLength >= 30 && seo.titleLength <= 70) seoScore += 20;
    else if (seo.title) seoScore += 10;
    if (seo.hasMetaDescription && seo.metaDescriptionLength >= 120 && seo.metaDescriptionLength <= 160) seoScore += 20;
    else if (seo.hasMetaDescription) seoScore += 10;
    if (seo.h1Count === 1) seoScore += 15;
    else if (seo.h1Count > 1) seoScore += 8;
    if (seo.hasOgTags) seoScore += 10;
    if (seo.hasSchemaMarkup) seoScore += 20;
    if (seo.wordCount >= 500) seoScore += 10;
    else if (seo.wordCount >= 300) seoScore += 5;
    if (seo.canonicalUrl) seoScore += 5;
    seoScore = Math.min(100, seoScore);
  }

  // ─── Mobile Score (0-100) ─────────────────────────────────────────────────
  let mobileScore = 0;
  if (analysis.hasWebsite && analysis.mobileDetails) {
    const mobile = analysis.mobileDetails;
    if (mobile.hasViewportMeta) mobileScore += 30;
    if (mobile.isResponsive) mobileScore += 30;
    if (!mobile.hasFixedWidth) mobileScore += 10;
    if (mobile.usesFlexbox || mobile.usesGrid) mobileScore += 15;
    if (mobile.hasMobileStylesheet) mobileScore += 10;
    if (mobile.hasTouchIcons) mobileScore += 5;
    mobileScore = Math.min(100, mobileScore);
  }

  // ─── Social Score (0-100) ─────────────────────────────────────────────────
  let socialScore = 0;
  if (analysis.socialDetails) {
    const social = analysis.socialDetails;
    if (social.hasFacebook) socialScore += 25;
    if (social.hasInstagram) socialScore += 25;
    if (social.hasGoogleBusiness) socialScore += 20;
    if (social.hasTwitter) socialScore += 10;
    if (social.hasLinkedin) socialScore += 10;
    if (social.hasYelp) socialScore += 5;
    if (social.hasYoutube) socialScore += 5;
    socialScore = Math.min(100, socialScore);
  }

  // ─── Opportunity & Legitimacy ──────────────────────────────────────────────
  const opportunity = calculateOpportunity(business, analysis);

  // ─── Overall Score ────────────────────────────────────────────────────────
  // Overall = weighted average, opportunity-focused
  const overallScore = Math.round(
    opportunity.opportunityScore * 0.45 +
    opportunity.legitimacyScore * 0.20 +
    (100 - websiteScore) * 0.15 +  // Inverted: lower website score = more opportunity
    (100 - seoScore) * 0.10 +
    (100 - mobileScore) * 0.05 +
    (100 - socialScore) * 0.05
  );

  const scoreId = uuidv4();

  // Save to DB
  const db = getDb();
  try {
    db.prepare(`
      INSERT OR REPLACE INTO scores (
        id, business_id, overall_score, website_score, seo_score, mobile_score,
        social_score, opportunity_score, legitimacy_score, reasons, outreach_angle,
        estimated_value, priority, scored_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      scoreId,
      business.id,
      overallScore,
      websiteScore,
      seoScore,
      mobileScore,
      socialScore,
      opportunity.opportunityScore,
      opportunity.legitimacyScore,
      JSON.stringify(opportunity.reasons),
      opportunity.outreachAngle,
      opportunity.estimatedValue,
      opportunity.priority,
      Date.now()
    );
  } catch (err) {
    logger.error(`Failed to save score: ${err instanceof Error ? err.message : String(err)}`);
  }

  return {
    id: scoreId,
    businessId: business.id,
    overallScore,
    websiteScore,
    seoScore,
    mobileScore,
    socialScore,
    opportunityScore: opportunity.opportunityScore,
    legitimacyScore: opportunity.legitimacyScore,
    reasons: opportunity.reasons,
    outreachAngle: opportunity.outreachAngle,
    estimatedValue: opportunity.estimatedValue,
    priority: opportunity.priority,
    scoredAt: Date.now(),
  };
}

export function getTopLeads(options: {
  minScore?: number;
  priority?: 'hot' | 'warm' | 'cold';
  limit?: number;
  city?: string;
  category?: string;
}): Array<ScoreRow & { business_name: string; business_city: string; business_category: string; business_website: string | null }> {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (options.minScore !== undefined) {
    conditions.push('s.overall_score >= ?');
    params.push(options.minScore);
  }
  if (options.priority) {
    conditions.push('s.priority = ?');
    params.push(options.priority);
  }
  if (options.city) {
    conditions.push('LOWER(b.city) = LOWER(?)');
    params.push(options.city);
  }
  if (options.category) {
    conditions.push('LOWER(b.category) LIKE LOWER(?)');
    params.push(`%${options.category}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = options.limit ?? 50;

  return db.prepare(`
    SELECT s.*, b.name as business_name, b.city as business_city,
           b.category as business_category, b.website as business_website
    FROM scores s
    JOIN businesses b ON s.business_id = b.id
    ${where}
    ORDER BY s.overall_score DESC
    LIMIT ?
  `).all(...params, limit) as Array<ScoreRow & { business_name: string; business_city: string; business_category: string; business_website: string | null }>;
}
