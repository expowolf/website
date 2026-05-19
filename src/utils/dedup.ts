import levenshtein from 'fast-levenshtein';

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function namesSimilar(a: string, b: string, threshold = 0.8): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);

  if (na === nb) return true;

  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return true;

  const distance = levenshtein.get(na, nb);
  const similarity = 1 - distance / maxLen;

  return similarity >= threshold;
}

export function phonesSame(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  return na.length >= 10 && na === nb;
}

export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    return parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return url.toLowerCase().replace(/^www\./, '');
  }
}

export function urlsSame(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return normalizeUrl(a) === normalizeUrl(b);
}

export function isDuplicate(
  candidate: { name: string; phone?: string | null; address?: string | null },
  existing: { name: string; phone?: string | null; address?: string | null }
): boolean {
  // Same phone number = same business
  if (candidate.phone && existing.phone && phonesSame(candidate.phone, existing.phone)) {
    return true;
  }

  // Similar name + same address area
  if (namesSimilar(candidate.name, existing.name, 0.85)) {
    if (!candidate.address || !existing.address) return true;

    // Compare address numerics
    const aNum = candidate.address.match(/^\d+/)?.[0];
    const bNum = existing.address.match(/^\d+/)?.[0];
    if (aNum && bNum && aNum === bNum) return true;
  }

  return false;
}

export function deduplicateBusinesses<
  T extends { name: string; phone?: string | null; address?: string | null }
>(businesses: T[]): T[] {
  const deduplicated: T[] = [];

  for (const business of businesses) {
    const isDup = deduplicated.some((existing) => isDuplicate(business, existing));
    if (!isDup) {
      deduplicated.push(business);
    }
  }

  return deduplicated;
}
