import { getIndustryMultiplier } from './weights.js';
import type { FullAnalysisResult } from '../analyzers/index.js';
import type { BusinessRow } from '../db/schema.js';

export interface OpportunityAssessment {
  estimatedValue: string;
  monthlyRetainerPotential: string;
  opportunityScore: number;
  legitimacyScore: number;
  outreachAngle: string;
  priority: 'hot' | 'warm' | 'cold';
  reasons: string[];
}

export function calculateOpportunity(
  business: BusinessRow,
  analysis: FullAnalysisResult
): OpportunityAssessment {
  const reasons: string[] = [];
  let opportunityPoints = 0;
  let legitimacyPoints = 0;

  // ─── Opportunity scoring ───────────────────────────────────────────────────
  if (!analysis.hasWebsite) {
    opportunityPoints += 40;
    reasons.push('No website detected — highest opportunity');
  } else if (analysis.httpStatus && analysis.httpStatus >= 400) {
    opportunityPoints += 35;
    reasons.push(`Website is broken (HTTP ${analysis.httpStatus})`);
  } else {
    if (!analysis.hasSsl) {
      opportunityPoints += 15;
      reasons.push('No SSL certificate — security risk for visitors');
    }
    if (!analysis.isMobileFriendly) {
      opportunityPoints += 15;
      reasons.push('Not mobile-friendly — losing mobile traffic');
    }
    if (!analysis.hasMetaDescription) {
      opportunityPoints += 10;
      reasons.push('Missing meta description — hurts search rankings');
    }
    if (!analysis.hasSchema) {
      opportunityPoints += 10;
      reasons.push('No schema markup — missing rich search results');
    }
    if (!analysis.hasOgTags) {
      opportunityPoints += 5;
      reasons.push('Missing Open Graph tags — poor social sharing');
    }
    if (analysis.pageSpeedScore !== null && analysis.pageSpeedScore < 50) {
      opportunityPoints += 15;
      reasons.push(`Low page speed score: ${analysis.pageSpeedScore}/100`);
    }
    if (analysis.techDetails?.isOutdated) {
      opportunityPoints += 20;
      reasons.push(...(analysis.techDetails.outdatedReasons.slice(0, 2)));
    }
    if (analysis.wordCount !== null && analysis.wordCount < 300) {
      opportunityPoints += 5;
      reasons.push('Very thin website content');
    }
    if (analysis.seoDetails && analysis.seoDetails.h1Count === 0) {
      opportunityPoints += 5;
      reasons.push('No H1 heading tag found');
    }
  }

  if (!analysis.socialDetails?.hasSocialPresence) {
    opportunityPoints += 5;
    reasons.push('No social media presence found');
  }

  // ─── Legitimacy scoring ───────────────────────────────────────────────────
  // Based on reviews and rating (legitimate businesses worth targeting)
  if (business.review_count !== null) {
    if (business.review_count >= 50) legitimacyPoints += 30;
    else if (business.review_count >= 20) legitimacyPoints += 20;
    else if (business.review_count >= 5) legitimacyPoints += 10;
    else legitimacyPoints += 5;
  } else {
    legitimacyPoints += 15; // Unknown = assume real
  }

  if (business.rating !== null) {
    if (business.rating >= 4.5) legitimacyPoints += 30;
    else if (business.rating >= 4.0) legitimacyPoints += 20;
    else if (business.rating >= 3.5) legitimacyPoints += 10;
    else legitimacyPoints += 5;
  } else {
    legitimacyPoints += 15;
  }

  if (business.phone) legitimacyPoints += 20;
  if (business.address) legitimacyPoints += 20;

  const legitimacyScore = Math.min(100, legitimacyPoints);

  // Normalize opportunity score to 0-100
  const rawOpportunity = Math.min(100, opportunityPoints);

  // Apply industry multiplier
  const industry = getIndustryMultiplier(business.category);
  const opportunityScore = Math.min(100, rawOpportunity * industry.multiplier);

  // ─── Outreach angle ───────────────────────────────────────────────────────
  let outreachAngle = '';
  if (!analysis.hasWebsite) {
    outreachAngle = `${business.name} has no website. In today's market, ${business.review_count ?? 'many'} reviews shows they're established — a professional website could significantly increase their leads.`;
  } else if (analysis.httpStatus && analysis.httpStatus >= 400) {
    outreachAngle = `${business.name}'s website is currently down (error ${analysis.httpStatus}), which means they're losing customers right now. This is an urgent fix opportunity.`;
  } else if (!analysis.isMobileFriendly && !analysis.hasSsl) {
    outreachAngle = `${business.name}'s website is missing both SSL security and mobile optimization — two critical issues that hurt their search rankings and customer trust.`;
  } else if (!analysis.isMobileFriendly) {
    outreachAngle = `${business.name}'s website isn't mobile-friendly. Over 60% of searches are on mobile — they're losing significant traffic.`;
  } else if (!analysis.hasSsl) {
    outreachAngle = `${business.name}'s website lacks SSL security. Browsers show a "Not Secure" warning that drives customers away.`;
  } else if (analysis.techDetails?.isOutdated) {
    outreachAngle = `${business.name} is using outdated web technology (${analysis.techDetails.outdatedReasons[0]}). A modernized site would improve performance and trust.`;
  } else {
    outreachAngle = `${business.name} has room to improve their SEO and online visibility to attract more local customers.`;
  }

  // ─── Priority classification ──────────────────────────────────────────────
  const combinedScore = (opportunityScore * 0.7) + (legitimacyScore * 0.3);
  let priority: 'hot' | 'warm' | 'cold';
  if (combinedScore >= 65) priority = 'hot';
  else if (combinedScore >= 40) priority = 'warm';
  else priority = 'cold';

  return {
    estimatedValue: industry.estimatedProjectValue,
    monthlyRetainerPotential: estimateRetainer(business.category),
    opportunityScore: Math.round(opportunityScore),
    legitimacyScore: Math.round(legitimacyScore),
    outreachAngle,
    priority,
    reasons,
  };
}

function estimateRetainer(category: string | null): string {
  const cat = category?.toLowerCase() ?? '';
  if (cat.includes('dental') || cat.includes('medical') || cat.includes('doctor')) return '$500-$2,000/mo';
  if (cat.includes('lawyer') || cat.includes('attorney')) return '$500-$1,500/mo';
  if (cat.includes('contractor') || cat.includes('hvac') || cat.includes('roofing')) return '$300-$800/mo';
  if (cat.includes('real estate')) return '$400-$1,000/mo';
  return '$200-$600/mo';
}
