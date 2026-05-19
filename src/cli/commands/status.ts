import chalk from 'chalk';
import Table from 'cli-table3';
import { getDb } from '../../db/index.js';
import { printDashboardHeader, printStats } from '../dashboard.js';
import { getCostByDay } from '../../db/cost-tracker.js';

export function runStatus(): void {
  printDashboardHeader();
  printStats();

  // Recent activity
  const db = getDb();
  const recentScans = db.prepare(`
    SELECT b.name, s.status, s.scan_type, datetime(s.started_at/1000, 'unixepoch') as started
    FROM scans s
    JOIN businesses b ON s.business_id = b.id
    ORDER BY s.started_at DESC
    LIMIT 10
  `).all() as Array<{ name: string; status: string; scan_type: string; started: string }>;

  if (recentScans.length > 0) {
    console.log(chalk.bold.white('\nRecent Scans:\n'));
    const table = new Table({
      head: [chalk.white('Business'), chalk.white('Type'), chalk.white('Status'), chalk.white('Started')],
      style: { head: [], border: ['gray'] },
      colWidths: [35, 8, 10, 22],
    });

    for (const scan of recentScans) {
      const statusColor =
        scan.status === 'done' ? chalk.green :
        scan.status === 'failed' ? chalk.red :
        scan.status === 'running' ? chalk.yellow :
        chalk.gray;

      table.push([
        chalk.white(truncate(scan.name, 33)),
        chalk.gray(scan.scan_type),
        statusColor(scan.status),
        chalk.gray(scan.started),
      ]);
    }

    console.log(table.toString());
  }

  // Job queue status
  const jobStats = db.prepare(`
    SELECT status, COUNT(*) as count FROM jobs GROUP BY status
  `).all() as Array<{ status: string; count: number }>;

  if (jobStats.length > 0) {
    console.log(chalk.bold.white('\nJob Queue:\n'));
    const jobTable = new Table({
      head: [chalk.white('Status'), chalk.white('Count')],
      style: { head: [], border: ['gray'] },
    });

    for (const stat of jobStats) {
      const statusColor =
        stat.status === 'done' ? chalk.green :
        stat.status === 'failed' ? chalk.red :
        stat.status === 'running' ? chalk.yellow :
        chalk.gray;

      jobTable.push([statusColor(stat.status), chalk.white(String(stat.count))]);
    }

    console.log(jobTable.toString());
  }

  // Cost by day (last 7 days)
  const dailyCosts = getCostByDay().slice(0, 7);
  if (dailyCosts.length > 0) {
    console.log(chalk.bold.white('\nCost History (last 7 days):\n'));
    const costTable = new Table({
      head: [chalk.white('Date'), chalk.white('Cost')],
      style: { head: [], border: ['gray'] },
    });

    for (const day of dailyCosts) {
      costTable.push([
        chalk.gray(day.date),
        chalk.green(`$${day.total.toFixed(4)}`),
      ]);
    }

    console.log(costTable.toString());
  }

  console.log();
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.substring(0, maxLen - 2) + '..';
}
