import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, type BusinessData, type SearchOptions } from './base.js';
import { cacheGet, cacheSet, makeCacheKey } from '../cache/index.js';
import { logger } from '../utils/logger.js';

export class BingMapsScraper extends BaseScraper {
  readonly name = 'bing_maps';

  async searchBusinesses(options: SearchOptions): Promise<BusinessData[]> {
    const { city, state, category, limit = 20 } = options;
    const cacheKey = makeCacheKey('bing_maps', city, state ?? '', category, String(limit));

    const cached = cacheGet<BusinessData[]>(cacheKey);
    if (cached) {
      logger.info(`Bing Maps cache hit for ${city} - ${category}`);
      return cached;
    }

    const results = await this.searchViaBingLocal(city, state, category, limit);

    if (results.length > 0) {
      cacheSet(cacheKey, results, 7);
    }

    return results;
  }

  private async searchViaBingLocal(
    city: string,
    state: string | undefined,
    category: string,
    limit: number
  ): Promise<BusinessData[]> {
    const location = state ? `${city}, ${state}` : city;
    const query = encodeURIComponent(`${category} near ${location}`);
    const url = `https://www.bing.com/maps/search?q=${query}&cp=&lvl=12&FORM=ANNTA1`;

    logger.info(`Bing Maps scraping: ${category} in ${location}`);

    try {
      const response = await axios.get(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
        },
        timeout: 15000,
      });

      const $ = cheerio.load(response.data as string);
      const results: BusinessData[] = [];

      // Try JSON-LD structured data first
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const json = JSON.parse($(el).html() ?? '{}') as Record<string, unknown>;
          const items = json['@graph'] as unknown[] | undefined ?? (Array.isArray(json) ? json : [json]);
          for (const item of items) {
            const it = item as Record<string, unknown>;
            if (
              it['@type'] === 'LocalBusiness' ||
              it['@type'] === 'Restaurant' ||
              it['@type'] === 'Store'
            ) {
              const address = it['address'] as Record<string, string> | undefined;
              results.push({
                name: String(it['name'] ?? ''),
                phone: this.sanitizePhone(String(it['telephone'] ?? '')),
                address: address?.streetAddress ?? null,
                city: address?.addressLocality ?? city,
                state: address?.addressRegion ?? state,
                zip: address?.postalCode ?? null,
                website: this.sanitizeUrl(String(it['url'] ?? '')),
                category,
                source: this.name,
                rating: parseFloat(String(it['ratingValue'] ?? '0')) || null,
              });
            }
          }
        } catch {
          // Ignore parse errors
        }
      });

      // Fallback: Parse business listings from Bing Maps HTML
      if (results.length === 0) {
        $('.b_lstItem, [class*="businessCard"], .lc_card, .b_localCard').each((i, el) => {
          if (i >= limit) return false;

          const name = $(el).find('h2, h3, .name, [class*="title"]').first().text().trim();
          if (!name) return true;

          const phone = $(el).find('[class*="phone"], .b_phone').first().text().trim();
          const address = $(el).find('[class*="address"], .b_address').first().text().trim();
          const website = $(el).find('a[href*="http"]:not([href*="bing.com"])').first().attr('href');
          const ratingText = $(el).find('[class*="rating"]').first().text().trim();
          const rating = parseFloat(ratingText) || null;

          results.push({
            name,
            phone: this.sanitizePhone(phone),
            address: address || null,
            city,
            state,
            website: this.sanitizeUrl(website),
            category,
            source: this.name,
            rating,
          });

          return true;
        });
      }

      logger.info(`Bing Maps found ${results.length} businesses`);
      return results.slice(0, limit);
    } catch (err) {
      logger.warn(`Bing Maps scraping failed: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }
}
