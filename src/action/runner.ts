import os from 'node:os';
import { scanRepository } from '../core/scanner.js';
import {
  writeActionOutput,
  writeJsonReportFile,
  writeStepSummaryFile,
} from './github.js';
import { parseActionInputs, resolveWorkspaceScanPath } from './inputs.js';
import { evaluateFailurePolicy, getReadinessScore } from './policy.js';
import { formatStepSummary } from './summary.js';
import type { ActionRunResult } from './types.js';

/**
 * Executes Pathway as a GitHub Action without modifying the scanned repository.
 */
export async function runAction(
  env: NodeJS.ProcessEnv = process.env,
  version = '0.1.0',
): Promise<ActionRunResult> {
  const inputs = parseActionInputs(env);
  const targetPath = await resolveWorkspaceScanPath(env, inputs.scanPath);
  const report = await scanRepository(targetPath);

  const readinessScore = getReadinessScore(report);
  const findingsCount = report.findings.length;

  const runnerTemp = env['RUNNER_TEMP']?.trim();
  const reportTempDir = runnerTemp !== undefined && runnerTemp.length > 0 ? runnerTemp : os.tmpdir();
  const reportPath = await writeJsonReportFile(reportTempDir, report);

  let summaryWritten = false;
  const summaryFile = env['GITHUB_STEP_SUMMARY']?.trim();
  if (inputs.writeSummary && summaryFile !== undefined && summaryFile.length > 0) {
    const markdown = formatStepSummary(report, version);
    await writeStepSummaryFile(summaryFile, markdown);
    summaryWritten = true;
  }

  const outputFile = env['GITHUB_OUTPUT']?.trim();
  if (outputFile !== undefined && outputFile.length > 0) {
    await writeActionOutput(outputFile, 'readiness-score', String(readinessScore));
    await writeActionOutput(outputFile, 'findings-count', String(findingsCount));
    await writeActionOutput(outputFile, 'report-path', reportPath);
  }

  const evaluation = evaluateFailurePolicy(report, inputs);

  return {
    outputs: {
      readinessScore,
      findingsCount,
      reportPath,
    },
    evaluation,
    summaryWritten,
  };
}
