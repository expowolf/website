import { getQueue } from './index.js';
import { analyzeBusiness } from '../analyzers/index.js';
import { scoreBusiness } from '../scoring/index.js';
import { generateAiSummary } from '../ai/index.js';
import { getBusinessById } from '../scrapers/index.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';

export const ANALYSIS_JOB_TYPE = 'analyze_business';

export interface AnalysisJobPayload {
  businessId: string;
  scanType?: 'quick' | 'deep';
  runAi?: boolean;
}

export function registerAnalysisHandler(): void {
  const queue = getQueue({ maxConcurrency: config.maxAnalysisConcurrency });

  queue.registerHandler<AnalysisJobPayload>(ANALYSIS_JOB_TYPE, async (job) => {
    const { businessId, scanType = 'quick', runAi = false } = job.payload;

    const business = getBusinessById(businessId);
    if (!business) {
      throw new Error(`Business not found: ${businessId}`);
    }

    logger.info(`Analyzing business: ${business.name} (${businessId})`);

    // Run website analysis
    const analysis = await analyzeBusiness(business, scanType);

    // Score the business
    const score = scoreBusiness(business, analysis);

    logger.info(
      `Scored ${business.name}: overall=${score.overallScore}, priority=${score.priority}`
    );

    // Run AI analysis if enabled and score meets threshold
    if (
      runAi &&
      config.useAiAnalysis &&
      score.overallScore >= config.aiScoreThreshold
    ) {
      try {
        await generateAiSummary(business, analysis, score);
        logger.info(`AI summary generated for ${business.name}`);
      } catch (err) {
        logger.warn(
          `AI analysis failed for ${business.name}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  });
}

export function enqueueAnalysisJob(payload: AnalysisJobPayload, priority = 0): string {
  const queue = getQueue();
  return queue.enqueue(ANALYSIS_JOB_TYPE, payload, { priority, maxAttempts: 2 });
}
