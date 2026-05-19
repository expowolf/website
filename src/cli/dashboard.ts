import chalk from 'chalk';
import Table from 'cli-table3';
import { getDb } from '../db/index.js';
import { getCostByService, getDailyCost, getTotalCost } from '../db/cost-tracker.js';
import { getTopLeads } from '../scoring/index.js';

export function printDashboardHeader(): void {
  console.log(chalk.bold.cyan('\n╔══════════════════════════════════════════════════════╗'));
  console.log(chalk.bold.cyan('║       LOCAL BUSINESS LEAD GENERATION TOOL           ║'));
  console.log(chalk.bold.cyan('╚══════════════════════════════════════════════════════╝\n'));
}

export function printStats(): void {
  const db = getDb();

  const businessCount = (db.prepare('SELECT COUNT(*) as c FROM businesses').get() as { c: number }).c;
  const scanCount = (db.prepare('SELECT COUNT(*) as c FROM scans WHERE status = ?').get('done') as { c: number }).c;
  const scoreCount = (db.prepare('SELECT COUNT(*) as c FROM scores').get() as { c: number }).c;
  const hotLeads = (db.prepare("SELECT COUNT(*) as c FROM scores WHERE priority = 'hot'").get() as { c: number }).c;
  const warmLeads = (db.prepare("SELECT COUNT(*) as c FROM scores WHERE priority = 'warm'").get() as { c: number }).c;

  const jobStats = db.prepare(`
    SELECT status, COUNT(*) as count FROM jobs GROUP BY status
  `).all() as Array<{ status: string; count: number }>;

  const pendingJobs = jobStats.find((j) => j.status === 'pending')?.count ?? 0;
  const runningJobs = jobStats.find((j) => j.status === 'running')?.count ?? 0;

  const dailyCost = getDailyCost();
  const totalCost = getTotalCost();

  const table = new Table({
    head: [chalk.white('Metric'), chalk.white('Value')],
    style: { head: [], border: ['gray'] },
  });

  table.push(
    [chalk.cyan('Total Businesses'), chalk.white(businessCount.toLocaleString())],
    [chalk.cyan('Completed Scans'), chalk.white(scanCount.toLocaleString())],
    [chalk.cyan('Scored Leads'), chalk.white(scoreCount.toLocaleString())],
    [chalk.red('Hot Leads'), chalk.red(hotLeads.toLocaleString())],
    [chalk.yellow('Warm Leads'), chalk.yellow(warmLeads.toLocaleString())],
    [chalk.gray('Pending Jobs'), chalk.white(pendingJobs.toLocaleString())],
    [chalk.gray('Running Jobs'), chalk.white(runningJobs.toLocaleString())],
    [chalk.green('Daily Cost'), chalk.green(`$${dailyCost.toFixed(4)}`)],
    [chalk.green('Total Cost'), chalk.green(`$${totalCost.toFixed(4)}`)],
  );

  console.log(table.toString());
}

export function printTopLeads(limit = 10, minScore = 0): void {
  const leads = getTopLeads({ limit, minScore });

  if (leads.length === 0) {
    console.log(chalk.yellow('\nNo leads found. Run a scan first.\n'));
    return;
  }

  console.log(chalk.bold.white(`\n${chalk.cyan('Top Leads')} (${leads.length} shown):\n`));

  const table = new Table({
    head: [
      chalk.white('#'),
      chalk.white('Business'),
      chalk.white('City'),
      chalk.white('Category'),
      chalk.white('Score'),
      chalk.white('Priority'),
      chalk.white('Est. Value'),
      chalk.white('Website'),
    ],
    style: { head: [], border: ['gray'] },
    colWidths: [4, 28, 15, 18, 8, 9, 14, 8],
    wordWrap: true,
  });

  leads.forEach((lead, i) => {
    const priorityColor = lead.priority === 'hot' ? chalk.red : lead.priority === 'warm' ? chalk.yellow : chalk.gray;
    const scoreColor = lead.overall_score >= 70 ? chalk.red : lead.overall_score >= 50 ? chalk.yellow : chalk.white;

    table.push([
      chalk.gray(String(i + 1)),
      chalk.white(truncate(lead.business_name, 26)),
      chalk.gray(truncate(lead.business_city ?? '', 13)),
      chalk.gray(truncate(lead.business_category ?? '', 16)),
      scoreColor(String(lead.overall_score)),
      priorityColor(lead.priority.toUpperCase()),
      chalk.green(lead.estimated_value ?? 'N/A'),
      lead.business_website ? chalk.blue('Yes') : chalk.red('No'),
    ]);
  });

  console.log(table.toString());
}

export function printCosts(): void {
  const breakdown = getCostByService();
  const dailyCost = getDailyCost();
  const totalCost = getTotalCost();

  console.log(chalk.bold.white('\nCost Breakdown:\n'));

  if (breakdown.length === 0) {
    console.log(chalk.gray('No costs tracked yet.\n'));
    return;
  }

  const table = new Table({
    head: [chalk.white('Service'), chalk.white('Operations'), chalk.white('Total Cost')],
    style: { head: [], border: ['gray'] },
  });

  for (const row of breakdown) {
    table.push([
      chalk.cyan(row.service),
      chalk.white(row.operation_count.toLocaleString()),
      chalk.green(`$${row.total_cost.toFixed(6)}`),
    ]);
  }

  console.log(table.toString());
  console.log(`\n${chalk.bold('Today\'s spend:')} ${chalk.green(`$${dailyCost.toFixed(4)}`)}`);
  console.log(`${chalk.bold('Total spend:')}   ${chalk.green(`$${totalCost.toFixed(4)}`)}\n`);
}

export function printScanProgress(city: string, category: string, current: number, total: number): void {
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  const bar = progressBar(pct, 30);
  process.stdout.write(`\r${chalk.cyan('Scanning')} ${city}/${category}: ${bar} ${pct}% (${current}/${total})`);
  if (current >= total) process.stdout.write('\n');
}

function progressBar(percent: number, width: number): string {
  const filled = Math.round((percent / 100) * width);
  const empty = width - filled;
  return chalk.green('█'.repeat(filled)) + chalk.gray('░'.repeat(empty));
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.substring(0, maxLen - 2) + '..';
}
