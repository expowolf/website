import { v4 as uuidv4 } from 'uuid';
import { getDb } from './index.js';
import { logger } from '../utils/logger.js';
import config from '../config.js';

export interface CostEntry {
  service: string;
  operation: string;
  tokens_in?: number;
  tokens_out?: number;
  cost_usd: number;
  business_id?: string;
}

export async function trackCost(entry: CostEntry): Promise<void> {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO cost_tracking (id, timestamp, service, operation, tokens_in, tokens_out, cost_usd, business_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uuidv4(),
      Date.now(),
      entry.service,
      entry.operation,
      entry.tokens_in ?? null,
      entry.tokens_out ?? null,
      entry.cost_usd,
      entry.business_id ?? null
    );

    // Check budget
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const dailyTotal = getDailyCost();
    if (dailyTotal >= config.alertThresholdUsd) {
      logger.warn(`Budget alert: Daily spend $${dailyTotal.toFixed(4)} approaching limit $${config.dailyBudgetUsd}`);
    }
    if (dailyTotal >= config.dailyBudgetUsd) {
      throw new Error(`Daily budget of $${config.dailyBudgetUsd} exceeded. Current: $${dailyTotal.toFixed(4)}`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Daily budget')) throw err;
    logger.warn(`Cost tracking error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function getDailyCost(): number {
  const db = getDb();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const row = db
    .prepare('SELECT SUM(cost_usd) as total FROM cost_tracking WHERE timestamp >= ?')
    .get(todayStart.getTime()) as { total: number | null };
  return row?.total ?? 0;
}

export function getTotalCost(): number {
  const db = getDb();
  const row = db
    .prepare('SELECT SUM(cost_usd) as total FROM cost_tracking')
    .get() as { total: number | null };
  return row?.total ?? 0;
}

export interface CostBreakdown {
  service: string;
  total_cost: number;
  operation_count: number;
}

export function getCostByService(): CostBreakdown[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT service, SUM(cost_usd) as total_cost, COUNT(*) as operation_count
       FROM cost_tracking
       GROUP BY service
       ORDER BY total_cost DESC`
    )
    .all() as CostBreakdown[];
}

export function getCostByDay(): Array<{ date: string; total: number }> {
  const db = getDb();
  return db
    .prepare(
      `SELECT date(timestamp/1000, 'unixepoch') as date, SUM(cost_usd) as total
       FROM cost_tracking
       GROUP BY date
       ORDER BY date DESC
       LIMIT 30`
    )
    .all() as Array<{ date: string; total: number }>;
}
