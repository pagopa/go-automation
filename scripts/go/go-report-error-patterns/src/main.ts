/**
 * Go Report Error Patterns - Main Logic Module
 *
 * Implements CloudWatch alarm history querying, automatic evaluation datapoint time-window
 * extraction, pattern analysis execution and frequency reporting across modular reports.
 */

import type { GOScript } from '@go-automation/go-script';
import { analyzeAlarm } from './libs/alarm-analysis.js';
import { loadAlarmConfigs } from './libs/alarm-config.js';
import { exportAllReports, validateHtmlReportOptions } from './libs/report.js';
import type { GeneratedReports } from './types/GeneratedReports.js';

/**
 * Main script execution function
 *
 * @param script - The GOScript instance for logging and prompts
 */
export async function main(script: GOScript): Promise<void> {
  script.logger.section('Starting Go Report Error Patterns');
  await validateHtmlReportOptions(script);

  const alarmConfigs = await loadAlarmConfigs(script);
  const reports: GeneratedReports[] = [];
  for (const item of alarmConfigs) {
    reports.push(...(await analyzeAlarm(script, item)));
  }

  await exportAllReports(script, reports);

  script.logger.success('Analisi dei pattern completata con successo.');
}
