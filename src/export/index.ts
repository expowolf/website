import fs from 'fs';
import path from 'path';
import { getDb } from '../db/index.js';
import { logger } from '../utils/logger.js';
import type { ScoreRow, BusinessRow, ScanRow } from '../db/schema.js';

export interface ExportRecord {
  id: string;
  name: string;
  website: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  category: string | null;
  source: string | null;
  rating: number | null;
  review_count: number | null;
  overall_score: number;
  priority: string;
  opportunity_score: number;
  legitimacy_score: number;
  website_score: number;
  seo_score: number;
  mobile_score: number;
  social_score: number;
  has_website: boolean;
  has_ssl: boolean;
  is_mobile_friendly: boolean;
  has_meta_description: boolean;
  has_schema: boolean;
  page_speed_score: number | null;
  tech_stack: string | null;
  issues: string;
  outreach_angle: string | null;
  estimated_value: string | null;
  ai_summary: string | null;
}

function getExportData(options: {
  minScore?: number;
  priority?: string;
  city?: string;
  category?: string;
  limit?: number;
}): ExportRecord[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (options.minScore !== undefined) {
    conditions.push('s.overall_score >= ?');
    params.push(options.minScore);
  }
  if (options.priority) {
    conditions.push('s.priority = ?');
    params.push(options.priority);
  }
  if (options.city) {
    conditions.push('LOWER(b.city) = LOWER(?)');
    params.push(options.city);
  }
  if (options.category) {
    conditions.push('LOWER(b.category) LIKE LOWER(?)');
    params.push(`%${options.category}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = options.limit ?? 1000;

  const rows = db.prepare(`
    SELECT
      b.id, b.name, b.website, b.phone, b.address, b.city, b.state,
      b.category, b.source, b.rating, b.review_count,
      s.overall_score, s.priority, s.opportunity_score, s.legitimacy_score,
      s.website_score, s.seo_score, s.mobile_score, s.social_score,
      s.reasons, s.outreach_angle, s.estimated_value, s.ai_summary,
      sc.has_website, sc.has_ssl, sc.is_mobile_friendly,
      sc.has_meta_description, sc.has_schema, sc.page_speed_score, sc.tech_stack
    FROM scores s
    JOIN businesses b ON s.business_id = b.id
    LEFT JOIN scans sc ON sc.business_id = b.id
      AND sc.id = (SELECT id FROM scans WHERE business_id = b.id ORDER BY started_at DESC LIMIT 1)
    ${where}
    GROUP BY b.id
    ORDER BY s.overall_score DESC
    LIMIT ?
  `).all(...params, limit) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row['id'] ?? ''),
    name: String(row['name'] ?? ''),
    website: row['website'] as string | null,
    phone: row['phone'] as string | null,
    address: row['address'] as string | null,
    city: row['city'] as string | null,
    state: row['state'] as string | null,
    category: row['category'] as string | null,
    source: row['source'] as string | null,
    rating: row['rating'] as number | null,
    review_count: row['review_count'] as number | null,
    overall_score: Number(row['overall_score'] ?? 0),
    priority: String(row['priority'] ?? 'cold'),
    opportunity_score: Number(row['opportunity_score'] ?? 0),
    legitimacy_score: Number(row['legitimacy_score'] ?? 0),
    website_score: Number(row['website_score'] ?? 0),
    seo_score: Number(row['seo_score'] ?? 0),
    mobile_score: Number(row['mobile_score'] ?? 0),
    social_score: Number(row['social_score'] ?? 0),
    has_website: Boolean(row['has_website']),
    has_ssl: Boolean(row['has_ssl']),
    is_mobile_friendly: Boolean(row['is_mobile_friendly']),
    has_meta_description: Boolean(row['has_meta_description']),
    has_schema: Boolean(row['has_schema']),
    page_speed_score: row['page_speed_score'] as number | null,
    tech_stack: row['tech_stack'] as string | null,
    issues: parseReasons(row['reasons'] as string | null),
    outreach_angle: row['outreach_angle'] as string | null,
    estimated_value: row['estimated_value'] as string | null,
    ai_summary: row['ai_summary'] as string | null,
  }));
}

function parseReasons(reasons: string | null): string {
  if (!reasons) return '';
  try {
    const arr = JSON.parse(reasons) as string[];
    return arr.join(' | ');
  } catch {
    return reasons;
  }
}

export function exportToCsv(
  outputPath: string,
  options: {
    minScore?: number;
    priority?: string;
    city?: string;
    category?: string;
    limit?: number;
  } = {}
): number {
  const records = getExportData(options);

  if (records.length === 0) {
    logger.warn('No records to export');
    return 0;
  }

  const headers = [
    'Name', 'City', 'State', 'Category', 'Phone', 'Website',
    'Overall Score', 'Priority', 'Estimated Value',
    'Opportunity Score', 'Legitimacy Score',
    'Website Score', 'SEO Score', 'Mobile Score', 'Social Score',
    'Has Website', 'Has SSL', 'Mobile Friendly', 'Has Meta Desc', 'Has Schema',
    'Page Speed', 'Issues', 'Outreach Angle', 'Rating', 'Reviews',
    'Address', 'Source', 'AI Summary',
  ];

  const rows = records.map((r) => [
    csvEscape(r.name),
    csvEscape(r.city ?? ''),
    csvEscape(r.state ?? ''),
    csvEscape(r.category ?? ''),
    csvEscape(r.phone ?? ''),
    csvEscape(r.website ?? ''),
    String(r.overall_score),
    r.priority,
    csvEscape(r.estimated_value ?? ''),
    String(r.opportunity_score),
    String(r.legitimacy_score),
    String(r.website_score),
    String(r.seo_score),
    String(r.mobile_score),
    String(r.social_score),
    r.has_website ? 'Yes' : 'No',
    r.has_ssl ? 'Yes' : 'No',
    r.is_mobile_friendly ? 'Yes' : 'No',
    r.has_meta_description ? 'Yes' : 'No',
    r.has_schema ? 'Yes' : 'No',
    r.page_speed_score !== null ? String(r.page_speed_score) : 'N/A',
    csvEscape(r.issues),
    csvEscape(r.outreach_angle ?? ''),
    r.rating !== null ? String(r.rating) : '',
    r.review_count !== null ? String(r.review_count) : '',
    csvEscape(r.address ?? ''),
    csvEscape(r.source ?? ''),
    csvEscape(r.ai_summary ? r.ai_summary.substring(0, 200) : ''),
  ]);

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(outputPath, csv, 'utf8');
  logger.info(`Exported ${records.length} records to ${outputPath}`);
  return records.length;
}

export function exportToJson(
  outputPath: string,
  options: {
    minScore?: number;
    priority?: string;
    city?: string;
    category?: string;
    limit?: number;
  } = {}
): number {
  const records = getExportData(options);

  if (records.length === 0) {
    logger.warn('No records to export');
    return 0;
  }

  const output = {
    exported_at: new Date().toISOString(),
    total: records.length,
    filters: options,
    leads: records.map((r) => ({
      business: {
        id: r.id,
        name: r.name,
        category: r.category,
        phone: r.phone,
        website: r.website,
        address: r.address,
        city: r.city,
        state: r.state,
        rating: r.rating,
        review_count: r.review_count,
        source: r.source,
      },
      scores: {
        overall: r.overall_score,
        priority: r.priority,
        opportunity: r.opportunity_score,
        legitimacy: r.legitimacy_score,
        website: r.website_score,
        seo: r.seo_score,
        mobile: r.mobile_score,
        social: r.social_score,
      },
      website_issues: {
        has_website: r.has_website,
        has_ssl: r.has_ssl,
        is_mobile_friendly: r.is_mobile_friendly,
        has_meta_description: r.has_meta_description,
        has_schema: r.has_schema,
        page_speed_score: r.page_speed_score,
        tech_stack: r.tech_stack ? JSON.parse(r.tech_stack) as unknown : null,
        issues: r.issues.split(' | ').filter(Boolean),
      },
      outreach: {
        estimated_value: r.estimated_value,
        outreach_angle: r.outreach_angle,
        ai_summary: r.ai_summary ? JSON.parse(r.ai_summary) as unknown : null,
      },
    })),
  };

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
  logger.info(`Exported ${records.length} records to ${outputPath}`);
  return records.length;
}

function csvEscape(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
