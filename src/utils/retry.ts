import { logger } from './logger.js';

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffFactor?: number;
  retryOn?: (error: Error) => boolean;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxAttempts = 3,
    initialDelayMs = 1000,
    maxDelayMs = 30000,
    backoffFactor = 2,
    retryOn = () => true,
  } = options;

  let lastError: Error = new Error('Unknown error');
  let delay = initialDelayMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));

      if (attempt === maxAttempts || !retryOn(lastError)) {
        throw lastError;
      }

      logger.debug(`Attempt ${attempt} failed, retrying in ${delay}ms: ${lastError.message}`);
      await sleep(delay + jitter(delay * 0.1));
      delay = Math.min(delay * backoffFactor, maxDelayMs);
    }
  }

  throw lastError;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(maxMs: number): number {
  return Math.random() * maxMs;
}

export function isRetryableHttpError(err: Error): boolean {
  const message = err.message.toLowerCase();
  // Retry on network errors and 5xx status codes
  return (
    message.includes('econnreset') ||
    message.includes('econnrefused') ||
    message.includes('etimedout') ||
    message.includes('enotfound') ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('status code 5') ||
    message.includes('status code 429')
  );
}
