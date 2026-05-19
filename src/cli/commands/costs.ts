import chalk from 'chalk';
import Table from 'cli-table3';
import { printDashboardHeader, printCosts } from '../dashboard.js';
import { getCostByDay } from '../../db/cost-tracker.js';
import config from '../../config.js';

export function runCosts(): void {
  printDashboardHeader();
  printCosts();

  const dailyCosts = getCostByDay();
  if (dailyCosts.length > 0) {
    console.log(chalk.bold.white('Daily Cost History:\n'));
    const table = new Table({
      head: [chalk.white('Date'), chalk.white('Spend')],
      style: { head: [], border: ['gray'] },
    });

    for (const day of dailyCosts) {
      const overBudget = day.total >= config.dailyBudgetUsd;
      const color = overBudget
        ? chalk.red
        : day.total >= config.alertThresholdUsd
          ? chalk.yellow
          : chalk.green;
      table.push([chalk.gray(day.date), color(`$${day.total.toFixed(4)}`)]);
    }

    console.log(table.toString());
  }

  console.log(`\n${chalk.gray('Daily budget limit:')}  ${chalk.white(`$${config.dailyBudgetUsd}`)}`);
  console.log(`${chalk.gray('Alert threshold:')}     ${chalk.white(`$${config.alertThresholdUsd}`)}\n`);
}
