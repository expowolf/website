import axios from 'axios';
import dns from 'dns/promises';
import { logger } from '../utils/logger.js';
import config from '../config.js';

export interface WebsiteDetectionResult {
  hasWebsite: boolean;
  url: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  hasSsl: boolean;
  redirectCount: number;
  loadTimeMs: number | null;
  dnsResolvable: boolean;
  errorMessage: string | null;
}

export async function detectWebsite(websiteUrl: string | null): Promise<WebsiteDetectionResult> {
  if (!websiteUrl) {
    return {
      hasWebsite: false,
      url: null,
      finalUrl: null,
      httpStatus: null,
      hasSsl: false,
      redirectCount: 0,
      loadTimeMs: null,
      dnsResolvable: false,
      errorMessage: 'No website URL provided',
    };
  }

  const url = websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`;

  // Check DNS resolution first
  let dnsResolvable = false;
  try {
    const hostname = new URL(url).hostname;
    await dns.lookup(hostname);
    dnsResolvable = true;
  } catch {
    return {
      hasWebsite: true,
      url: websiteUrl,
      finalUrl: null,
      httpStatus: null,
      hasSsl: false,
      redirectCount: 0,
      loadTimeMs: null,
      dnsResolvable: false,
      errorMessage: 'DNS resolution failed',
    };
  }

  const startTime = Date.now();
  const redirectUrls: string[] = [];

  try {
    const response = await axios.get(url, {
      timeout: config.requestTimeoutMs,
      maxRedirects: 10,
      validateStatus: () => true,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      onRedirect: (resp: { headers: Record<string, string> }) => {
        if (resp.headers.location) {
          redirectUrls.push(resp.headers.location);
        }
      },
    } as Parameters<typeof axios.get>[1]);

    const loadTimeMs = Date.now() - startTime;
    const finalUrl = (response.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? url;
    const hasSsl = finalUrl.startsWith('https://') || url.startsWith('https://');

    return {
      hasWebsite: true,
      url: websiteUrl,
      finalUrl,
      httpStatus: response.status,
      hasSsl,
      redirectCount: redirectUrls.length,
      loadTimeMs,
      dnsResolvable: true,
      errorMessage: response.status >= 400 ? `HTTP ${response.status}` : null,
    };
  } catch (err) {
    const loadTimeMs = Date.now() - startTime;
    const message = err instanceof Error ? err.message : String(err);

    // Try HTTP fallback if HTTPS fails
    if (url.startsWith('https://')) {
      const httpUrl = url.replace('https://', 'http://');
      try {
        const fallbackResp = await axios.get(httpUrl, {
          timeout: config.requestTimeoutMs,
          maxRedirects: 5,
          validateStatus: () => true,
        });
        return {
          hasWebsite: true,
          url: websiteUrl,
          finalUrl: httpUrl,
          httpStatus: fallbackResp.status,
          hasSsl: false,
          redirectCount: 0,
          loadTimeMs: Date.now() - startTime,
          dnsResolvable: true,
          errorMessage: null,
        };
      } catch {
        // Both failed
      }
    }

    return {
      hasWebsite: true,
      url: websiteUrl,
      finalUrl: null,
      httpStatus: null,
      hasSsl: false,
      redirectCount: 0,
      loadTimeMs,
      dnsResolvable,
      errorMessage: message.substring(0, 200),
    };
  }
}
