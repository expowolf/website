import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';
import { logger } from '../utils/logger.js';
import type { JobRow } from '../db/schema.js';

export interface Job<T = unknown> {
  id: string;
  jobType: string;
  payload: T;
  priority: number;
  attempts: number;
  maxAttempts: number;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  nextRetryAt: number | null;
  error: string | null;
  status: 'pending' | 'running' | 'done' | 'failed';
}

export type JobHandler<T = unknown> = (job: Job<T>) => Promise<void>;

export class JobQueue {
  private handlers = new Map<string, JobHandler>();
  private running = new Map<string, Promise<void>>();
  private maxConcurrency: number;
  private isRunning = false;
  private pollIntervalMs: number;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: { maxConcurrency?: number; pollIntervalMs?: number } = {}) {
    this.maxConcurrency = options.maxConcurrency ?? 5;
    this.pollIntervalMs = options.pollIntervalMs ?? 500;
  }

  registerHandler<T>(jobType: string, handler: JobHandler<T>): void {
    this.handlers.set(jobType, handler as JobHandler);
  }

  enqueue<T>(jobType: string, payload: T, options: { priority?: number; maxAttempts?: number } = {}): string {
    const db = getDb();
    const id = uuidv4();

    db.prepare(`
      INSERT INTO jobs (id, job_type, status, payload, priority, attempts, max_attempts, created_at)
      VALUES (?, ?, 'pending', ?, ?, 0, ?, ?)
    `).run(
      id,
      jobType,
      JSON.stringify(payload),
      options.priority ?? 0,
      options.maxAttempts ?? 3,
      Date.now()
    );

    return id;
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.pollTimer = setInterval(() => {
      void this.processNext();
    }, this.pollIntervalMs);
    logger.info(`Job queue started (concurrency=${this.maxConcurrency})`);
  }

  stop(): void {
    this.isRunning = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    logger.info('Job queue stopped');
  }

  async waitForCompletion(): Promise<void> {
    while (this.running.size > 0 || this.getPendingCount() > 0) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  getPendingCount(): number {
    const db = getDb();
    const row = db
      .prepare("SELECT COUNT(*) as count FROM jobs WHERE status IN ('pending', 'running')")
      .get() as { count: number };
    return row.count;
  }

  getStats(): { pending: number; running: number; done: number; failed: number } {
    const db = getDb();
    const rows = db
      .prepare("SELECT status, COUNT(*) as count FROM jobs GROUP BY status")
      .all() as Array<{ status: string; count: number }>;

    const stats = { pending: 0, running: 0, done: 0, failed: 0 };
    for (const row of rows) {
      if (row.status in stats) {
        stats[row.status as keyof typeof stats] = row.count;
      }
    }
    return stats;
  }

  private async processNext(): Promise<void> {
    if (this.running.size >= this.maxConcurrency) return;

    const db = getDb();
    const now = Date.now();

    // Pick next eligible job
    const job = db.prepare(`
      SELECT * FROM jobs
      WHERE status = 'pending'
        AND (next_retry_at IS NULL OR next_retry_at <= ?)
      ORDER BY priority DESC, created_at ASC
      LIMIT 1
    `).get(now) as JobRow | undefined;

    if (!job) return;

    // Mark as running
    const updated = db.prepare(`
      UPDATE jobs SET status = 'running', started_at = ?, attempts = attempts + 1
      WHERE id = ? AND status = 'pending'
    `).run(now, job.id);

    if (updated.changes === 0) return; // Another process grabbed it

    const jobObj: Job = {
      id: job.id,
      jobType: job.job_type,
      payload: JSON.parse(job.payload) as unknown,
      priority: job.priority,
      attempts: job.attempts + 1,
      maxAttempts: job.max_attempts,
      createdAt: job.created_at,
      startedAt: now,
      completedAt: null,
      nextRetryAt: null,
      error: null,
      status: 'running',
    };

    const handler = this.handlers.get(job.job_type);
    if (!handler) {
      logger.warn(`No handler for job type: ${job.job_type}`);
      db.prepare("UPDATE jobs SET status = 'failed', error = ? WHERE id = ?")
        .run(`No handler registered for job type: ${job.job_type}`, job.id);
      return;
    }

    const promise = this.executeJob(jobObj, handler).finally(() => {
      this.running.delete(job.id);
    });

    this.running.set(job.id, promise);
  }

  private async executeJob(job: Job, handler: JobHandler): Promise<void> {
    const db = getDb();

    try {
      await handler(job);

      db.prepare(`
        UPDATE jobs SET status = 'done', completed_at = ?, error = NULL
        WHERE id = ?
      `).run(Date.now(), job.id);

      logger.debug(`Job ${job.id} (${job.jobType}) completed`);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      logger.warn(`Job ${job.id} (${job.jobType}) failed (attempt ${job.attempts}/${job.maxAttempts}): ${errorMessage}`);

      if (job.attempts >= job.maxAttempts) {
        db.prepare(`
          UPDATE jobs SET status = 'failed', error = ?, completed_at = ?
          WHERE id = ?
        `).run(errorMessage, Date.now(), job.id);
        logger.error(`Job ${job.id} permanently failed after ${job.maxAttempts} attempts`);
      } else {
        // Exponential backoff retry
        const delayMs = Math.min(1000 * Math.pow(2, job.attempts), 60000);
        const nextRetryAt = Date.now() + delayMs;

        db.prepare(`
          UPDATE jobs SET status = 'pending', error = ?, next_retry_at = ?
          WHERE id = ?
        `).run(errorMessage, nextRetryAt, job.id);

        logger.info(`Job ${job.id} scheduled for retry in ${delayMs}ms`);
      }
    }
  }

  resetStuckJobs(): number {
    const db = getDb();
    // Reset jobs that have been 'running' for too long (>5 minutes)
    const stuckThreshold = Date.now() - 5 * 60 * 1000;
    const result = db.prepare(`
      UPDATE jobs SET status = 'pending', started_at = NULL
      WHERE status = 'running' AND started_at < ?
    `).run(stuckThreshold);
    return result.changes;
  }
}

// Singleton queue instance
let _queue: JobQueue | null = null;

export function getQueue(options?: { maxConcurrency?: number }): JobQueue {
  if (!_queue) {
    _queue = new JobQueue(options);
  }
  return _queue;
}
