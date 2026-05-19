import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { withRetry, isRetryableHttpError } from './retry.js';
import { logger } from './logger.js';
import config from '../config.js';

interface RateLimiter {
  requestsPerSecond: number;
  lastRequestTime: number;
}

const rateLimiters = new Map<string, RateLimiter>();

async function enforceRateLimit(key: string, requestsPerSecond: number): Promise<void> {
  let limiter = rateLimiters.get(key);
  if (!limiter) {
    limiter = { requestsPerSecond, lastRequestTime: 0 };
    rateLimiters.set(key, limiter);
  }

  const minInterval = 1000 / requestsPerSecond;
  const now = Date.now();
  const elapsed = now - limiter.lastRequestTime;

  if (elapsed < minInterval) {
    await new Promise((resolve) => setTimeout(resolve, minInterval - elapsed));
  }

  limiter.lastRequestTime = Date.now();
}

export function createHttpClient(baseURL?: string, rateLimitKey?: string): AxiosInstance {
  const instance = axios.create({
    baseURL,
    timeout: config.requestTimeoutMs,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.5',
      'Accept-Encoding': 'gzip, deflate, br',
      Connection: 'keep-alive',
    },
  });

  instance.interceptors.request.use(async (reqConfig) => {
    if (rateLimitKey) {
      await enforceRateLimit(rateLimitKey, config.scraperRateLimit);
    }
    return reqConfig;
  });

  instance.interceptors.response.use(
    (response) => response,
    (error) => {
      if (error.response) {
        const status = error.response.status as number;
        logger.debug(`HTTP ${status} for ${error.config?.url ?? 'unknown'}`);
      }
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  );

  return instance;
}

export async function fetchWithRetry(
  url: string,
  options: AxiosRequestConfig = {},
  rateLimitKey?: string
): Promise<AxiosResponse> {
  const client = createHttpClient(undefined, rateLimitKey);

  return withRetry(
    () => client.get(url, options),
    {
      maxAttempts: config.maxRetries,
      initialDelayMs: 1000,
      retryOn: isRetryableHttpError,
    }
  );
}

export async function fetchHtml(url: string, rateLimitKey = 'default'): Promise<string> {
  try {
    const response = await fetchWithRetry(
      url,
      {
        responseType: 'text',
        maxRedirects: 5,
        validateStatus: (status) => status < 500,
      },
      rateLimitKey
    );
    return typeof response.data === 'string' ? response.data : String(response.data);
  } catch (err) {
    throw new Error(`Failed to fetch ${url}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function headRequest(url: string): Promise<{
  status: number;
  headers: Record<string, string>;
  finalUrl: string;
  redirectCount: number;
}> {
  const client = createHttpClient();
  const redirectUrls: string[] = [];

  client.interceptors.response.use((response) => {
    if (response.request?.res?.responseUrl) {
      redirectUrls.push(response.request.res.responseUrl as string);
    }
    return response;
  });

  try {
    const response = await client.head(url, {
      maxRedirects: 10,
      validateStatus: () => true,
    });

    return {
      status: response.status,
      headers: response.headers as Record<string, string>,
      finalUrl: redirectUrls[redirectUrls.length - 1] ?? url,
      redirectCount: redirectUrls.length,
    };
  } catch (err) {
    throw new Error(
      `HEAD request failed for ${url}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}
