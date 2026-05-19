import type { BusinessRow } from '../db/schema.js';
import type { FullAnalysisResult } from '../analyzers/index.js';
import type { BusinessScore } from '../scoring/index.js';

export function buildQuickSummaryPrompt(
  business: BusinessRow,
  analysis: FullAnalysisResult,
  score: BusinessScore
): string {
  const issues = score.reasons.slice(0, 5).join('; ');
  const techInfo = analysis.techDetails
    ? `CMS: ${analysis.techDetails.cms ?? 'unknown'}, Outdated: ${analysis.techDetails.isOutdated}`
    : 'Tech: unknown';

  return `Analyze this local business lead. Return JSON only, no explanation.

Business: ${business.name}
Category: ${business.category ?? 'unknown'}
Location: ${business.city ?? 'unknown'}, ${business.state ?? ''}
Reviews: ${business.review_count ?? 0} (${business.rating ?? 'N/A'} stars)
Has Website: ${analysis.hasWebsite}
SSL: ${analysis.hasSsl}
Mobile Friendly: ${analysis.isMobileFriendly}
${techInfo}
Score: ${score.overallScore}/100 (${score.priority})
Issues: ${issues}

Return: {"pitch": "2-3 sentence cold outreach", "subject_line": "email subject", "key_pain": "top pain point", "quick_wins": ["win1","win2"]}`;
}

export function buildDeepAnalysisPrompt(
  business: BusinessRow,
  analysis: FullAnalysisResult,
  score: BusinessScore
): string {
  return `You are a web agency sales expert. Analyze this local business and create a targeted outreach strategy. JSON only.

BUSINESS:
Name: ${business.name}
Category: ${business.category ?? 'unknown'}
City: ${business.city ?? 'unknown'}, ${business.state ?? ''}
Phone: ${business.phone ?? 'none'}
Rating: ${business.rating ?? 'N/A'}/5 (${business.review_count ?? 0} reviews)

WEBSITE ANALYSIS:
Has Site: ${analysis.hasWebsite}
SSL: ${analysis.hasSsl}
Mobile: ${analysis.isMobileFriendly}
Meta Desc: ${analysis.hasMetaDescription}
Schema: ${analysis.hasSchema}
Speed Score: ${analysis.pageSpeedScore ?? 'N/A'}/100
CMS: ${analysis.techDetails?.cms ?? 'unknown'}
Outdated Tech: ${analysis.techDetails?.isOutdated ? analysis.techDetails.outdatedReasons.join(', ') : 'no'}
Social Platforms: ${analysis.socialDetails?.totalPlatforms ?? 0}

SCORES:
Overall: ${score.overallScore}/100
Website: ${score.websiteScore}/100
SEO: ${score.seoScore}/100
Mobile: ${score.mobileScore}/100
Social: ${score.socialScore}/100
Priority: ${score.priority}

Return JSON: {
  "executive_summary": "2-3 sentences",
  "cold_email": {"subject": "...", "body": "3-4 sentences, personalized"},
  "proposal_points": ["point1", "point2", "point3"],
  "estimated_timeline": "...",
  "upsell_opportunities": ["...", "..."],
  "risk_factors": ["...", "..."]
}`;
}
