import chalk from 'chalk';
import Table from 'cli-table3';
import path from 'path';
import { getTopLeads } from '../../scoring/index.js';
import { exportToCsv, exportToJson } from '../../export/index.js';
import { printDashboardHeader } from '../dashboard.js';

export interface ListOptions {
  minScore?: number;
  priority?: 'hot' | 'warm' | 'cold';
  city?: string;
  category?: string;
  limit?: number;
  export?: string;
  format?: 'csv' | 'json';
  verbose?: boolean;
}

export function runList(options: ListOptions): void {
  printDashboardHeader();

  const leads = getTopLeads({
    minScore: options.minScore ?? 0,
    priority: options.priority,
    city: options.city,
    category: options.category,
    limit: options.limit ?? 50,
  });

  if (leads.length === 0) {
    console.log(chalk.yellow('No leads found matching your criteria.\n'));
    console.log(chalk.gray('Try running: npm run cli scan <city> --category <category>\n'));
    return;
  }

  console.log(chalk.bold.white(`Found ${chalk.cyan(String(leads.length))} leads:\n`));

  if (options.verbose) {
    // Detailed view
    for (const lead of leads) {
      const priorityColor = lead.priority === 'hot' ? chalk.red : lead.priority === 'warm' ? chalk.yellow : chalk.gray;
      const priorityIcon = lead.priority === 'hot' ? '🔥' : lead.priority === 'warm' ? '⚡' : '❄';

      console.log(chalk.bold(`${priorityIcon} ${lead.business_name}`));
      console.log(`   ${chalk.gray('Location:')}  ${lead.business_city ?? 'N/A'}`);
      console.log(`   ${chalk.gray('Category:')}  ${lead.business_category ?? 'N/A'}`);
      console.log(`   ${chalk.gray('Score:')}     ${formatScore(lead.overall_score)}`);
      console.log(`   ${chalk.gray('Priority:')}  ${priorityColor(lead.priority.toUpperCase())}`);
      console.log(`   ${chalk.gray('Value:')}     ${chalk.green(lead.estimated_value ?? 'N/A')}`);
      console.log(`   ${chalk.gray('Website:')}   ${lead.business_website ? chalk.blue(lead.business_website) : chalk.red('None')}`);

      const reasons = parseReasons(lead.reasons);
      if (reasons.length > 0) {
        console.log(`   ${chalk.gray('Issues:')}`);
        for (const reason of reasons.slice(0, 3)) {
          console.log(`      ${chalk.yellow('•')} ${reason}`);
        }
      }

      if (lead.outreach_angle) {
        console.log(`   ${chalk.gray('Pitch:')}    ${chalk.italic(truncate(lead.outreach_angle, 100))}`);
      }

      console.log();
    }
  } else {
    // Compact table view
    const table = new Table({
      head: [
        chalk.white('#'),
        chalk.white('Business'),
        chalk.white('City'),
        chalk.white('Score'),
        chalk.white('Priority'),
        chalk.white('Value'),
        chalk.white('Website'),
        chalk.white('Top Issue'),
      ],
      style: { head: [], border: ['gray'] },
      colWidths: [4, 30, 16, 8, 9, 14, 8, 35],
      wordWrap: true,
    });

    leads.forEach((lead, i) => {
      const priorityColor = lead.priority === 'hot' ? chalk.red : lead.priority === 'warm' ? chalk.yellow : chalk.gray;
      const reasons = parseReasons(lead.reasons);

      table.push([
        chalk.gray(String(i + 1)),
        chalk.white(truncate(lead.business_name, 28)),
        chalk.gray(truncate(lead.business_city ?? '', 14)),
        formatScore(lead.overall_score),
        priorityColor(lead.priority.toUpperCase()),
        chalk.green(lead.estimated_value ?? 'N/A'),
        lead.business_website ? chalk.blue('Yes') : chalk.red('No'),
        chalk.gray(truncate(reasons[0] ?? '', 33)),
      ]);
    });

    console.log(table.toString());
  }

  // Export if requested
  if (options.export) {
    const format = options.format ?? 'csv';
    const ext = format === 'json' ? '.json' : '.csv';
    const outputPath = options.export.endsWith(ext)
      ? options.export
      : options.export + ext;

    let count: number;
    if (format === 'json') {
      count = exportToJson(outputPath, {
        minScore: options.minScore,
        priority: options.priority,
        city: options.city,
        category: options.category,
        limit: options.limit ?? 1000,
      });
    } else {
      count = exportToCsv(outputPath, {
        minScore: options.minScore,
        priority: options.priority,
        city: options.city,
        category: options.category,
        limit: options.limit ?? 1000,
      });
    }

    console.log(chalk.green(`\n✓ Exported ${count} records to ${outputPath}\n`));
  }
}

function formatScore(score: number): string {
  if (score >= 70) return chalk.red(String(score));
  if (score >= 50) return chalk.yellow(String(score));
  return chalk.white(String(score));
}

function parseReasons(reasons: string | null): string[] {
  if (!reasons) return [];
  try {
    return JSON.parse(reasons) as string[];
  } catch {
    return [reasons];
  }
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.substring(0, maxLen - 2) + '..';
}
