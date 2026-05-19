export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS businesses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  zip TEXT,
  category TEXT,
  source TEXT,
  rating REAL,
  review_count INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(name, address)
);

CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  scan_type TEXT NOT NULL DEFAULT 'quick',
  status TEXT NOT NULL DEFAULT 'pending',
  started_at INTEGER,
  completed_at INTEGER,
  has_website INTEGER,
  website_status INTEGER,
  has_ssl INTEGER,
  is_mobile_friendly INTEGER,
  has_meta_description INTEGER,
  has_og_tags INTEGER,
  has_schema INTEGER,
  page_speed_score INTEGER,
  tech_stack TEXT,
  social_profiles TEXT,
  raw_html_snippet TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS scores (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  overall_score REAL NOT NULL,
  website_score REAL NOT NULL,
  seo_score REAL NOT NULL,
  mobile_score REAL NOT NULL,
  social_score REAL NOT NULL,
  opportunity_score REAL NOT NULL,
  legitimacy_score REAL NOT NULL,
  reasons TEXT NOT NULL,
  outreach_angle TEXT,
  estimated_value TEXT,
  priority TEXT NOT NULL,
  scored_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payload TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  completed_at INTEGER,
  next_retry_at INTEGER,
  error TEXT
);

CREATE TABLE IF NOT EXISTS cost_tracking (
  id TEXT PRIMARY KEY,
  timestamp INTEGER NOT NULL,
  service TEXT NOT NULL,
  operation TEXT NOT NULL,
  tokens_in INTEGER,
  tokens_out INTEGER,
  cost_usd REAL NOT NULL,
  business_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_businesses_city ON businesses(city);
CREATE INDEX IF NOT EXISTS idx_businesses_category ON businesses(category);
CREATE INDEX IF NOT EXISTS idx_scans_business_id ON scans(business_id);
CREATE INDEX IF NOT EXISTS idx_scans_status ON scans(status);
CREATE INDEX IF NOT EXISTS idx_scores_business_id ON scores(business_id);
CREATE INDEX IF NOT EXISTS idx_scores_overall ON scores(overall_score DESC);
CREATE INDEX IF NOT EXISTS idx_scores_priority ON scores(priority);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_type ON jobs(job_type);
CREATE INDEX IF NOT EXISTS idx_cost_tracking_timestamp ON cost_tracking(timestamp);
CREATE INDEX IF NOT EXISTS idx_cost_tracking_service ON cost_tracking(service);
`;

export interface BusinessRow {
  id: string;
  name: string;
  website: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  category: string | null;
  source: string | null;
  rating: number | null;
  review_count: number | null;
  created_at: number;
  updated_at: number;
}

export interface ScanRow {
  id: string;
  business_id: string;
  scan_type: string;
  status: string;
  started_at: number | null;
  completed_at: number | null;
  has_website: number | null;
  website_status: number | null;
  has_ssl: number | null;
  is_mobile_friendly: number | null;
  has_meta_description: number | null;
  has_og_tags: number | null;
  has_schema: number | null;
  page_speed_score: number | null;
  tech_stack: string | null;
  social_profiles: string | null;
  raw_html_snippet: string | null;
  error: string | null;
}

export interface ScoreRow {
  id: string;
  business_id: string;
  overall_score: number;
  website_score: number;
  seo_score: number;
  mobile_score: number;
  social_score: number;
  opportunity_score: number;
  legitimacy_score: number;
  reasons: string;
  outreach_angle: string | null;
  estimated_value: string | null;
  priority: string;
  scored_at: number;
}

export interface JobRow {
  id: string;
  job_type: string;
  status: string;
  payload: string;
  priority: number;
  attempts: number;
  max_attempts: number;
  created_at: number;
  started_at: number | null;
  completed_at: number | null;
  next_retry_at: number | null;
  error: string | null;
}

export interface CostTrackingRow {
  id: string;
  timestamp: number;
  service: string;
  operation: string;
  tokens_in: number | null;
  tokens_out: number | null;
  cost_usd: number;
  business_id: string | null;
}
