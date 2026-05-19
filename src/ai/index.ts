import Anthropic from '@anthropic-ai/sdk';
import { trackCost } from '../db/cost-tracker.js';
import { cacheGet, cacheSet, makeCacheKey } from '../cache/index.js';
import { getDb } from '../db/index.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';
import { buildQuickSummaryPrompt, buildDeepAnalysisPrompt } from './prompts.js';
import type { BusinessRow } from '../db/schema.js';
import type { FullAnalysisResult } from '../analyzers/index.js';
import type { BusinessScore } from '../scoring/index.js';

export interface AiSummaryResult {
  pitch?: string;
  subject_line?: string;
  key_pain?: string;
  quick_wins?: string[];
  executive_summary?: string;
  cold_email?: { subject: string; body: string };
  proposal_points?: string[];
  estimated_timeline?: string;
  upsell_opportunities?: string[];
  risk_factors?: string[];
  model: string;
  tokensUsed: number;
  cost: number;
}

const HAIKU_MODEL = 'claude-haiku-4-5-20251001';
const SONNET_MODEL = 'claude-sonnet-4-6';

// Cost per million tokens (approximate)
const MODEL_COSTS = {
  [HAIKU_MODEL]: { input: 0.25 / 1_000_000, output: 1.25 / 1_000_000 },
  [SONNET_MODEL]: { input: 3.0 / 1_000_000, output: 15.0 / 1_000_000 },
};

export async function generateAiSummary(
  business: BusinessRow,
  analysis: FullAnalysisResult,
  score: BusinessScore
): Promise<AiSummaryResult | null> {
  if (!config.anthropicApiKey) {
    logger.warn('No Anthropic API key configured, skipping AI analysis');
    return null;
  }

  const cacheKey = makeCacheKey('ai_summary', business.id, String(score.overallScore));
  const cached = cacheGet<AiSummaryResult>(cacheKey);
  if (cached) {
    logger.debug(`AI summary cache hit for ${business.name}`);
    return cached;
  }

  // Choose model based on score — top 10% get Sonnet
  const isTopLead = score.overallScore >= 80;
  const model = isTopLead ? SONNET_MODEL : HAIKU_MODEL;

  const prompt = isTopLead
    ? buildDeepAnalysisPrompt(business, analysis, score)
    : buildQuickSummaryPrompt(business, analysis, score);

  const client = new Anthropic({ apiKey: config.anthropicApiKey });

  try {
    const response = await client.messages.create({
      model,
      max_tokens: isTopLead ? 1024 : 512,
      messages: [{ role: 'user', content: prompt }],
    });

    const inputTokens = response.usage.input_tokens;
    const outputTokens = response.usage.output_tokens;
    const costs = MODEL_COSTS[model] ?? { input: 0, output: 0 };
    const costUsd = inputTokens * costs.input + outputTokens * costs.output;

    await trackCost({
      service: 'anthropic',
      operation: `ai_summary_${isTopLead ? 'deep' : 'quick'}`,
      tokens_in: inputTokens,
      tokens_out: outputTokens,
      cost_usd: costUsd,
      business_id: business.id,
    });

    const textContent = response.content.find((c) => c.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      throw new Error('No text content in AI response');
    }

    // Parse JSON from response
    const jsonMatch = textContent.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON found in AI response');
    }

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;

    const result: AiSummaryResult = {
      ...parsed,
      model,
      tokensUsed: inputTokens + outputTokens,
      cost: costUsd,
    } as AiSummaryResult;

    // Cache for 30 days (AI analysis is expensive)
    cacheSet(cacheKey, result, 30);

    // Save AI summary to scores table
    saveAiSummary(business.id, result);

    return result;
  } catch (err) {
    logger.error(`AI analysis failed for ${business.name}: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
}

function saveAiSummary(businessId: string, result: AiSummaryResult): void {
  const db = getDb();
  try {
    const summary =
      result.executive_summary ??
      result.pitch ??
      null;

    db.prepare(`
      UPDATE scores SET ai_summary = ?
      WHERE business_id = ?
        AND scored_at = (SELECT MAX(scored_at) FROM scores WHERE business_id = ?)
    `).run(JSON.stringify(result), businessId, businessId);
  } catch (err) {
    logger.warn(`Failed to save AI summary: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function batchGenerateAiSummaries(
  leads: Array<{ business: BusinessRow; analysis: FullAnalysisResult; score: BusinessScore }>,
  options: { minScore?: number; maxItems?: number } = {}
): Promise<Map<string, AiSummaryResult>> {
  const results = new Map<string, AiSummaryResult>();
  const minScore = options.minScore ?? config.aiScoreThreshold;
  const maxItems = options.maxItems ?? 20;

  const eligible = leads
    .filter((l) => l.score.overallScore >= minScore)
    .slice(0, maxItems);

  logger.info(`Running AI analysis for ${eligible.length} eligible leads`);

  for (const { business, analysis, score } of eligible) {
    try {
      const result = await generateAiSummary(business, analysis, score);
      if (result) {
        results.set(business.id, result);
      }
      // Small delay to avoid rate limits
      await new Promise((r) => setTimeout(r, 500));
    } catch (err) {
      logger.warn(`AI failed for ${business.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return results;
}
