import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ScanReport } from '../core/types.js';

/**
 * Escapes data for GitHub Actions workflow commands (`::error::...`).
 */
export function escapeWorkflowCommandData(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

/**
 * Writes a single output to the GITHUB_OUTPUT file using a random heredoc delimiter
 * so values cannot spoof additional output keys.
 */
export async function writeActionOutput(
  outputFilePath: string,
  name: string,
  value: string,
): Promise<void> {
  if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name)) {
    throw new Error(`Invalid output name: ${name}`);
  }
  const delimiter = `ghadelimiter_${randomUUID().replace(/-/g, '')}`;
  const content = `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
  await fs.appendFile(outputFilePath, content, 'utf8');
}

/**
 * Appends Markdown content to the GITHUB_STEP_SUMMARY file.
 */
export async function writeStepSummaryFile(
  summaryFilePath: string,
  markdown: string,
): Promise<void> {
  await fs.appendFile(summaryFilePath, markdown, 'utf8');
}

/**
 * Saves the JSON ScanReport into a runner temporary directory (never inside the scanned repo).
 */
export async function writeJsonReportFile(tempDir: string, report: ScanReport): Promise<string> {
  await fs.mkdir(tempDir, { recursive: true });
  const fileName = `pathway-report-${Date.now()}-${randomUUID().slice(0, 8)}.json`;
  const reportPath = path.join(tempDir, fileName);
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');
  return reportPath;
}
