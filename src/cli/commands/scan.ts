import chalk from 'chalk';
import cliProgress from 'cli-progress';
import { searchAllSources, saveBusinesses, getBusinessById } from '../../scrapers/index.js';
import { analyzeBusiness } from '../../analyzers/index.js';
import { scoreBusiness } from '../../scoring/index.js';
import { getQueue } from '../../queue/index.js';
import { registerScrapeHandler } from '../../queue/scrape-queue.js';
import { registerAnalysisHandler } from '../../queue/analysis-queue.js';
import { printDashboardHeader, printTopLeads, printStats } from '../dashboard.js';
import { logger } from '../../utils/logger.js';
import config from '../../config.js';
import pLimit from 'p-limit';

export interface ScanOptions {
  category: string;
  limit: number;
  state?: string;
  minScore?: number;
  deep?: boolean;
  ai?: boolean;
  concurrent?: number;
}

export async function runScan(city: string, options: ScanOptions): Promise<void> {
  printDashboardHeader();
  console.log(chalk.bold(`Scanning: ${chalk.cyan(options.category)} in ${chalk.cyan(city)}`));
  console.log(chalk.gray(`Limit: ${options.limit} | Mode: ${options.deep ? 'deep' : 'quick'} | AI: ${options.ai ? 'yes' : 'no'}\n`));

  // Step 1: Scrape businesses
  console.log(chalk.bold.white('Step 1: Discovering businesses...'));
  const spinner = spinnerStart();

  let businesses;
  try {
    businesses = await searchAllSources({
      city,
      state: options.state,
      category: options.category,
      limit: options.limit,
    });
    spinner.stop();
    console.log(chalk.green(`✓ Found ${businesses.length} businesses\n`));
  } catch (err) {
    spinner.stop();
    console.error(chalk.red(`✗ Scraping failed: ${err instanceof Error ? err.message : String(err)}`));
    process.exit(1);
  }

  if (businesses.length === 0) {
    console.log(chalk.yellow('No businesses found. Try a different city or category.'));
    return;
  }

  // Step 2: Save to DB
  console.log(chalk.bold.white('Step 2: Saving businesses to database...'));
  const savedIds = await saveBusinesses(businesses);
  console.log(chalk.green(`✓ Saved ${savedIds.length} businesses\n`));

  // Step 3: Analyze websites
  console.log(chalk.bold.white('Step 3: Analyzing websites...\n'));

  const bar = new cliProgress.SingleBar({
    format: `${chalk.cyan('{bar}')} {percentage}% | {value}/{total} | ETA: {eta}s | {business}`,
    barCompleteChar: '█',
    barIncompleteChar: '░',
    hideCursor: true,
  });

  bar.start(savedIds.length, 0, { business: 'Starting...' });

  const concurrency = options.concurrent ?? config.maxAnalysisConcurrency;
  const limit = pLimit(concurrency);
  let processed = 0;
  const results: Array<{ id: string; score: number; priority: string; name: string }> = [];

  await Promise.all(
    savedIds.map((id) =>
      limit(async () => {
        const business = getBusinessById(id);
        if (!business) return;

        bar.update(processed, { business: truncate(business.name, 30) });

        try {
          const analysis = await analyzeBusiness(business, options.deep ? 'deep' : 'quick');
          const score = scoreBusiness(business, analysis);

          results.push({
            id,
            score: score.overallScore,
            priority: score.priority,
            name: business.name,
          });
        } catch (err) {
          logger.warn(`Analysis failed for ${business.name}: ${err instanceof Error ? err.message : String(err)}`);
        }

        processed++;
        bar.update(processed, { business: truncate(business?.name ?? '', 30) });
      })
    )
  );

  bar.stop();

  // Step 4: Summary
  const hot = results.filter((r) => r.priority === 'hot').length;
  const warm = results.filter((r) => r.priority === 'warm').length;
  const cold = results.filter((r) => r.priority === 'cold').length;

  console.log(chalk.bold.white('\nScan Complete!\n'));
  console.log(`${chalk.red('HOT')}  leads: ${chalk.red(String(hot))}`);
  console.log(`${chalk.yellow('WARM')} leads: ${chalk.yellow(String(warm))}`);
  console.log(`${chalk.gray('COLD')} leads: ${chalk.gray(String(cold))}`);
  console.log();

  printTopLeads(5, options.minScore ?? 0);
}

function spinnerStart(): { stop: () => void } {
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;
  const timer = setInterval(() => {
    process.stdout.write(`\r${chalk.cyan(frames[i % frames.length])} Searching...`);
    i++;
  }, 80);

  return {
    stop: () => {
      clearInterval(timer);
      process.stdout.write('\r');
    },
  };
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.substring(0, maxLen - 2) + '..';
}
