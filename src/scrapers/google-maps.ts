import axios from 'axios';
import { BaseScraper, type BusinessData, type SearchOptions } from './base.js';
import { cacheGet, cacheSet, makeCacheKey } from '../cache/index.js';
import { trackCost } from '../db/cost-tracker.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';

interface GooglePlacesResult {
  place_id: string;
  name: string;
  formatted_address?: string;
  formatted_phone_number?: string;
  website?: string;
  rating?: number;
  user_ratings_total?: number;
  types?: string[];
  geometry?: {
    location: { lat: number; lng: number };
  };
}

interface GooglePlacesNearbyResult {
  place_id: string;
  name: string;
  vicinity?: string;
  rating?: number;
  user_ratings_total?: number;
  types?: string[];
}

interface SerpApiResult {
  place_id?: string;
  title: string;
  address?: string;
  phone?: string;
  website?: string;
  rating?: number;
  reviews?: number;
  type?: string;
}

export class GoogleMapsScraper extends BaseScraper {
  readonly name = 'google_maps';

  async searchBusinesses(options: SearchOptions): Promise<BusinessData[]> {
    const { city, state, category, limit = 20 } = options;
    const cacheKey = makeCacheKey('google_maps', city, state ?? '', category, String(limit));

    const cached = cacheGet<BusinessData[]>(cacheKey);
    if (cached) {
      logger.info(`Google Maps cache hit for ${city} - ${category}`);
      return cached;
    }

    let results: BusinessData[] = [];

    if (config.serpApiKey) {
      results = await this.searchViaSerpApi(city, state, category, limit);
    } else if (config.googlePlacesApiKey) {
      results = await this.searchViaPlacesApi(city, state, category, limit);
    } else {
      logger.warn('No Google Maps API key configured, skipping Google Maps scraper');
      return [];
    }

    if (results.length > 0) {
      cacheSet(cacheKey, results, 7);
    }

    return results;
  }

  private async searchViaSerpApi(
    city: string,
    state: string | undefined,
    category: string,
    limit: number
  ): Promise<BusinessData[]> {
    const location = state ? `${city}, ${state}` : city;
    const query = `${category} in ${location}`;

    logger.info(`SerpAPI search: ${query}`);

    try {
      const response = await axios.get('https://serpapi.com/search', {
        params: {
          engine: 'google_maps',
          q: query,
          api_key: config.serpApiKey,
          num: Math.min(limit, 20),
          hl: 'en',
        },
        timeout: 15000,
      });

      await trackCost({
        service: 'serpapi',
        operation: 'google_maps_search',
        cost_usd: 0.005,
      });

      const localResults: SerpApiResult[] = response.data?.local_results ?? [];
      return localResults.slice(0, limit).map((r) => this.mapSerpApiResult(r, category));
    } catch (err) {
      logger.error(`SerpAPI error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private async searchViaPlacesApi(
    city: string,
    state: string | undefined,
    category: string,
    limit: number
  ): Promise<BusinessData[]> {
    const location = state ? `${city}, ${state}` : city;

    logger.info(`Google Places API search: ${category} in ${location}`);

    try {
      // First geocode the city
      const geocodeResp = await axios.get(
        'https://maps.googleapis.com/maps/api/geocode/json',
        {
          params: { address: location, key: config.googlePlacesApiKey },
          timeout: 10000,
        }
      );

      const geocodeResult = geocodeResp.data?.results?.[0];
      if (!geocodeResult) {
        logger.warn(`Could not geocode location: ${location}`);
        return [];
      }

      const { lat, lng } = geocodeResult.geometry.location as { lat: number; lng: number };

      // Search nearby
      const nearbyResp = await axios.get(
        'https://maps.googleapis.com/maps/api/place/nearbysearch/json',
        {
          params: {
            location: `${lat},${lng}`,
            radius: 10000,
            keyword: category,
            key: config.googlePlacesApiKey,
            maxresults: Math.min(limit, 20),
          },
          timeout: 10000,
        }
      );

      await trackCost({
        service: 'google_places',
        operation: 'nearby_search',
        cost_usd: 0.032,
      });

      const places: GooglePlacesNearbyResult[] = nearbyResp.data?.results ?? [];
      const businesses: BusinessData[] = [];

      // Fetch details for each place (up to limit)
      for (const place of places.slice(0, limit)) {
        const details = await this.fetchPlaceDetails(place.place_id, city, state, category);
        if (details) businesses.push(details);
        // Rate limit
        await new Promise((r) => setTimeout(r, 200));
      }

      return businesses;
    } catch (err) {
      logger.error(`Places API error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private async fetchPlaceDetails(
    placeId: string,
    city: string,
    state: string | undefined,
    category: string
  ): Promise<BusinessData | null> {
    try {
      const resp = await axios.get(
        'https://maps.googleapis.com/maps/api/place/details/json',
        {
          params: {
            place_id: placeId,
            fields:
              'name,formatted_address,formatted_phone_number,website,rating,user_ratings_total,types',
            key: config.googlePlacesApiKey,
          },
          timeout: 10000,
        }
      );

      await trackCost({
        service: 'google_places',
        operation: 'place_details',
        cost_usd: 0.017,
      });

      const r: GooglePlacesResult = resp.data?.result;
      if (!r) return null;

      return {
        name: r.name,
        website: this.sanitizeUrl(r.website),
        phone: this.sanitizePhone(r.formatted_phone_number),
        address: r.formatted_address,
        city,
        state,
        category,
        source: this.name,
        rating: r.rating,
        review_count: r.user_ratings_total,
      };
    } catch {
      return null;
    }
  }

  private mapSerpApiResult(r: SerpApiResult, category: string): BusinessData {
    // Parse address components from SerpAPI
    const addressParts = r.address?.split(',').map((p) => p.trim()) ?? [];

    return {
      name: r.title,
      website: this.sanitizeUrl(r.website),
      phone: this.sanitizePhone(r.phone),
      address: r.address ?? null,
      city: addressParts.length >= 2 ? addressParts[addressParts.length - 2] : null,
      state: null,
      category,
      source: this.name,
      rating: r.rating,
      review_count: r.reviews,
    };
  }
}
