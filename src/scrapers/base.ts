export interface BusinessData {
  name: string;
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  category?: string | null;
  source: string;
  rating?: number | null;
  review_count?: number | null;
}

export interface SearchOptions {
  city: string;
  state?: string;
  category: string;
  limit?: number;
}

export abstract class BaseScraper {
  abstract readonly name: string;

  abstract searchBusinesses(options: SearchOptions): Promise<BusinessData[]>;

  protected sanitizeUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    const trimmed = url.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      return parsed.href;
    } catch {
      return null;
    }
  }

  protected sanitizePhone(phone: string | null | undefined): string | null {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) return null;
    const last10 = digits.slice(-10);
    return `(${last10.slice(0, 3)}) ${last10.slice(3, 6)}-${last10.slice(6)}`;
  }
}
