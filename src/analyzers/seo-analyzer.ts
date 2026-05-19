import * as cheerio from 'cheerio';
import { logger } from '../utils/logger.js';

export interface SeoAnalysisResult {
  title: string | null;
  titleLength: number;
  metaDescription: string | null;
  metaDescriptionLength: number;
  hasMetaDescription: boolean;
  h1Tags: string[];
  h1Count: number;
  hasOgTags: boolean;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  hasSchemaMarkup: boolean;
  schemaTypes: string[];
  canonicalUrl: string | null;
  hasRobotsMeta: boolean;
  robotsContent: string | null;
  wordCount: number;
  hasKeywordsInTitle: boolean;
  imageCount: number;
  imagesWithoutAlt: number;
  internalLinkCount: number;
  externalLinkCount: number;
}

export function analyzeSeo(html: string, baseUrl?: string): SeoAnalysisResult {
  const $ = cheerio.load(html);

  // Title
  const title = $('title').first().text().trim() || null;
  const titleLength = title?.length ?? 0;

  // Meta description
  const metaDesc =
    $('meta[name="description"]').attr('content') ??
    $('meta[property="og:description"]').attr('content') ??
    null;
  const hasMetaDescription = !!metaDesc && metaDesc.trim().length > 0;

  // H1 tags
  const h1Tags: string[] = [];
  $('h1').each((_, el) => {
    const text = $(el).text().trim();
    if (text) h1Tags.push(text);
  });

  // OG tags
  const ogTitle = $('meta[property="og:title"]').attr('content') ?? null;
  const ogDescription = $('meta[property="og:description"]').attr('content') ?? null;
  const ogImage = $('meta[property="og:image"]').attr('content') ?? null;
  const hasOgTags = !!(ogTitle || ogDescription || ogImage);

  // Schema markup
  const schemaTypes: string[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const json = JSON.parse($(el).html() ?? '{}') as Record<string, unknown>;
      const type = json['@type'];
      if (typeof type === 'string') schemaTypes.push(type);
      if (Array.isArray(type)) schemaTypes.push(...type.map(String));
    } catch {
      // ignore
    }
  });
  $('[itemtype]').each((_, el) => {
    const itemtype = $(el).attr('itemtype');
    if (itemtype) {
      const typeName = itemtype.split('/').pop();
      if (typeName && !schemaTypes.includes(typeName)) schemaTypes.push(typeName);
    }
  });

  // Canonical
  const canonicalUrl = $('link[rel="canonical"]').attr('href') ?? null;

  // Robots meta
  const robotsMeta = $('meta[name="robots"]').attr('content') ?? null;
  const hasRobotsMeta = !!robotsMeta;

  // Word count
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const wordCount = bodyText ? bodyText.split(' ').filter((w) => w.length > 0).length : 0;

  // Images
  let imageCount = 0;
  let imagesWithoutAlt = 0;
  $('img').each((_, el) => {
    imageCount++;
    const alt = $(el).attr('alt');
    if (!alt || alt.trim() === '') imagesWithoutAlt++;
  });

  // Links
  let internalLinkCount = 0;
  let externalLinkCount = 0;
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    if (href.startsWith('http') || href.startsWith('//')) {
      if (baseUrl && href.includes(new URL(baseUrl).hostname)) {
        internalLinkCount++;
      } else {
        externalLinkCount++;
      }
    } else if (href.startsWith('/') || href.startsWith('.')) {
      internalLinkCount++;
    }
  });

  return {
    title,
    titleLength,
    metaDescription: metaDesc?.trim() ?? null,
    metaDescriptionLength: metaDesc?.trim().length ?? 0,
    hasMetaDescription,
    h1Tags,
    h1Count: h1Tags.length,
    hasOgTags,
    ogTitle,
    ogDescription,
    ogImage,
    hasSchemaMarkup: schemaTypes.length > 0,
    schemaTypes,
    canonicalUrl,
    hasRobotsMeta,
    robotsContent: robotsMeta,
    wordCount,
    hasKeywordsInTitle: titleLength > 0,
    imageCount,
    imagesWithoutAlt,
    internalLinkCount,
    externalLinkCount,
  };
}
