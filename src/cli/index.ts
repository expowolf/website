import { Command } from 'commander';
import chalk from 'chalk';
import { runScan } from './commands/scan.js';
import { runList } from './commands/list.js';
import { runStatus } from './commands/status.js';
import { runCosts } from './commands/costs.js';
import { runExport } from './commands/export.js';
import { closeDb } from '../db/index.js';

const program = new Command();

program
  .name('lead-gen')
  .description('Local business lead generation tool for finding businesses needing websites/SEO')
  .version('1.0.0');

// ─── scan command ──────────────────────────────────────────────────────────────
program
  .command('scan <city>')
  .description('Scan a city for local businesses needing web/SEO help')
  .option('-c, --category <category>', 'Business category to search', 'restaurant')
  .option('-l, --limit <number>', 'Max businesses to find', '20')
  .option('-s, --state <state>', 'State abbreviation (e.g. CA)')
  .option('--deep', 'Run deep analysis including PageSpeed', false)
  .option('--ai', 'Run AI analysis on high-scoring leads', false)
  .option('--min-score <number>', 'Minimum score to display', '0')
  .option('--concurrent <number>', 'Concurrent analysis jobs', '3')
  .action(async (city: string, opts: Record<string, string | boolean>) => {
    try {
      await runScan(city, {
        category: String(opts['category'] ?? 'restaurant'),
        limit: parseInt(String(opts['limit'] ?? '20'), 10),
        state: opts['state'] ? String(opts['state']) : undefined,
        deep: Boolean(opts['deep']),
        ai: Boolean(opts['ai']),
        minScore: parseInt(String(opts['minScore'] ?? '0'), 10),
        concurrent: parseInt(String(opts['concurrent'] ?? '3'), 10),
      });
    } catch (err) {
      console.error(chalk.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
    } finally {
      closeDb();
    }
  });

// ─── list command ──────────────────────────────────────────────────────────────
program
  .command('list')
  .description('List scored leads from the database')
  .option('--min-score <number>', 'Minimum overall score filter', '0')
  .option('--priority <priority>', 'Filter by priority: hot, warm, cold')
  .option('--city <city>', 'Filter by city')
  .option('--category <category>', 'Filter by category')
  .option('-l, --limit <number>', 'Max results to show', '50')
  .option('--export <path>', 'Export results to file')
  .option('--format <format>', 'Export format: csv or json', 'csv')
  .option('-v, --verbose', 'Show detailed view', false)
  .action((opts: Record<string, string | boolean>) => {
    try {
      runList({
        minScore: parseInt(String(opts['minScore'] ?? '0'), 10),
        priority: opts['priority'] as 'hot' | 'warm' | 'cold' | undefined,
        city: opts['city'] ? String(opts['city']) : undefined,
        category: opts['category'] ? String(opts['category']) : undefined,
        limit: parseInt(String(opts['limit'] ?? '50'), 10),
        export: opts['export'] ? String(opts['export']) : undefined,
        format: (opts['format'] as 'csv' | 'json') ?? 'csv',
        verbose: Boolean(opts['verbose']),
      });
    } catch (err) {
      console.error(chalk.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
    } finally {
      closeDb();
    }
  });

// ─── status command ────────────────────────────────────────────────────────────
program
  .command('status')
  .description('Show scan status and statistics')
  .action(() => {
    try {
      runStatus();
    } catch (err) {
      console.error(chalk.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
    } finally {
      closeDb();
    }
  });

// ─── costs command ────────────────────────────────────────────────────────────
program
  .command('costs')
  .description('Show API cost tracking')
  .action(() => {
    try {
      runCosts();
    } catch (err) {
      console.error(chalk.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
    } finally {
      closeDb();
    }
  });

// ─── export command ───────────────────────────────────────────────────────────
program
  .command('export')
  .description('Export leads to CSV or JSON')
  .option('--format <format>', 'Output format: csv or json', 'csv')
  .option('--output <path>', 'Output file path')
  .option('--min-score <number>', 'Minimum score filter', '0')
  .option('--priority <priority>', 'Filter by priority: hot, warm, cold')
  .option('--city <city>', 'Filter by city')
  .option('--category <category>', 'Filter by category')
  .option('-l, --limit <number>', 'Max records to export', '1000')
  .action((opts: Record<string, string | boolean>) => {
    try {
      runExport({
        format: (opts['format'] as 'csv' | 'json') ?? 'csv',
        output: opts['output'] ? String(opts['output']) : undefined,
        minScore: parseInt(String(opts['minScore'] ?? '0'), 10),
        priority: opts['priority'] as 'hot' | 'warm' | 'cold' | undefined,
        city: opts['city'] ? String(opts['city']) : undefined,
        category: opts['category'] ? String(opts['category']) : undefined,
        limit: parseInt(String(opts['limit'] ?? '1000'), 10),
      });
    } catch (err) {
      console.error(chalk.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
    } finally {
      closeDb();
    }
  });

// ─── resume command ───────────────────────────────────────────────────────────
program
  .command('resume')
  .description('Resume interrupted scans by reprocessing pending jobs')
  .action(async () => {
    const { getQueue } = await import('../queue/index.js');
    const { registerScrapeHandler } = await import('../queue/scrape-queue.js');
    const { registerAnalysisHandler } = await import('../queue/analysis-queue.js');

    try {
      const queue = getQueue();

      // Reset stuck jobs
      const reset = queue.resetStuckJobs();
      if (reset > 0) {
        console.log(chalk.yellow(`Reset ${reset} stuck jobs`));
      }

      const stats = queue.getStats();
      console.log(chalk.bold.white('Resuming interrupted jobs...'));
      console.log(chalk.gray(`Pending: ${stats.pending} | Failed: ${stats.failed}`));

      if (stats.pending === 0) {
        console.log(chalk.green('No pending jobs to resume.'));
        return;
      }

      registerScrapeHandler();
      registerAnalysisHandler();
      queue.start();

      await queue.waitForCompletion();
      queue.stop();

      console.log(chalk.green('✓ All jobs completed'));
    } catch (err) {
      console.error(chalk.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
    } finally {
      closeDb();
    }
  });

program.parse(process.argv);

// Show help if no command given
if (process.argv.length <= 2) {
  program.help();
}
