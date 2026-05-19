import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, type BusinessData, type SearchOptions } from './base.js';
import { cacheGet, cacheSet, makeCacheKey } from '../cache/index.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';

interface YelpApiBusiness {
  id: string;
  name: string;
  url: string;
  phone: string;
  rating: number;
  review_count: number;
  categories: Array<{ alias: string; title: string }>;
  location: {
    address1: string;
    city: string;
    state: string;
    zip_code: string;
  };
  is_closed: boolean;
}

export class YelpScraper extends BaseScraper {
  readonly name = 'yelp';

  async searchBusinesses(options: SearchOptions): Promise<BusinessData[]> {
    const { city, state, category, limit = 20 } = options;
    const cacheKey = makeCacheKey('yelp', city, state ?? '', category, String(limit));

    const cached = cacheGet<BusinessData[]>(cacheKey);
    if (cached) {
      logger.info(`Yelp cache hit for ${city} - ${category}`);
      return cached;
    }

    let results: BusinessData[] = [];

    if (config.yelpApiKey) {
      results = await this.searchViaApi(city, state, category, limit);
    } else {
      results = await this.searchViaScraping(city, state, category, limit);
    }

    if (results.length > 0) {
      cacheSet(cacheKey, results, 7);
    }

    return results;
  }

  private async searchViaApi(
    city: string,
    state: string | undefined,
    category: string,
    limit: number
  ): Promise<BusinessData[]> {
    const location = state ? `${city}, ${state}` : city;
    logger.info(`Yelp API search: ${category} in ${location}`);

    try {
      const response = await axios.get('https://api.yelp.com/v3/businesses/search', {
        headers: { Authorization: `Bearer ${config.yelpApiKey}` },
        params: {
          term: category,
          location,
          limit: Math.min(limit, 50),
          sort_by: 'review_count',
        },
        timeout: 10000,
      });

      const businesses: YelpApiBusiness[] = response.data?.businesses ?? [];
      return businesses.map((b) => ({
        name: b.name,
        website: null, // Yelp API doesn't return website, would need place details
        phone: this.sanitizePhone(b.phone),
        address: b.location.address1,
        city: b.location.city,
        state: b.location.state,
        zip: b.location.zip_code,
        category: b.categories[0]?.title ?? category,
        source: this.name,
        rating: b.rating,
        review_count: b.review_count,
      }));
    } catch (err) {
      logger.error(`Yelp API error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private async searchViaScraping(
    city: string,
    state: string | undefined,
    category: string,
    limit: number
  ): Promise<BusinessData[]> {
    const location = state ? `${city}+${state}` : city;
    const searchTerm = category.replace(/\s+/g, '+');
    const url = `https://www.yelp.com/search?find_desc=${searchTerm}&find_loc=${location}`;

    logger.info(`Yelp HTML scraping: ${url}`);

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

      // Try to extract from JSON-LD or structured data
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const json = JSON.parse($(el).html() ?? '{}') as Record<string, unknown>;
          if (json['@type'] === 'LocalBusiness' || json['@type'] === 'Restaurant') {
            const address = json['address'] as Record<string, string> | undefined;
            results.push({
              name: String(json['name'] ?? ''),
              phone: this.sanitizePhone(String(json['telephone'] ?? '')),
              address: address?.streetAddress ?? null,
              city: address?.addressLocality ?? city,
              state: address?.addressRegion ?? state,
              zip: address?.postalCode ?? null,
              website: this.sanitizeUrl(String(json['url'] ?? '')),
              category,
              source: this.name,
              rating: parseFloat(String(json['ratingValue'] ?? '0')) || null,
            });
          }
        } catch {
          // Ignore parse errors
        }
      });

      // Fallback: scrape business cards
      if (results.length === 0) {
        $('[class*="businessName"]').each((i, el) => {
          if (i >= limit) return false;
          const nameEl = $(el).find('a').first();
          const name = nameEl.text().trim();
          if (name) {
            results.push({
              name,
              city,
              state,
              category,
              source: this.name,
            });
          }
          return true;
        });
      }

      return results.slice(0, limit);
    } catch (err) {
      logger.warn(`Yelp scraping failed: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }
}
