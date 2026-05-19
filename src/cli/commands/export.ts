import chalk from 'chalk';
import path from 'path';
import { fileURLToPath } from 'url';
import { exportToCsv, exportToJson } from '../../export/index.js';
import { printDashboardHeader } from '../dashboard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface ExportCommandOptions {
  format?: 'csv' | 'json';
  output?: string;
  minScore?: number;
  priority?: 'hot' | 'warm' | 'cold';
  city?: string;
  category?: string;
  limit?: number;
}

export function runExport(options: ExportCommandOptions): void {
  printDashboardHeader();

  const format = options.format ?? 'csv';
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
  const defaultOutput = path.join(
    __dirname,
    '..',
    '..',
    '..',
    'data',
    `leads-${timestamp}.${format}`
  );
  const outputPath = options.output ?? defaultOutput;

  console.log(chalk.bold.white(`Exporting leads to ${format.toUpperCase()}...`));
  console.log(chalk.gray(`Output: ${outputPath}\n`));

  const exportOptions = {
    minScore: options.minScore,
    priority: options.priority,
    city: options.city,
    category: options.category,
    limit: options.limit ?? 1000,
  };

  let count: number;
  if (format === 'json') {
    count = exportToJson(outputPath, exportOptions);
  } else {
    count = exportToCsv(outputPath, exportOptions);
  }

  if (count > 0) {
    console.log(chalk.green(`✓ Exported ${count} leads to ${outputPath}\n`));
  } else {
    console.log(chalk.yellow('No leads found to export. Run a scan first.\n'));
  }
}
