import type { OnboardingSummary } from '../analyzers/index.js';
import type { ScanReport } from '../core/types.js';
import type { ActionInputs, FailureEvaluation } from './types.js';

export function getReadinessScore(report: ScanReport): number {
  const onboarding = report.metadata['onboarding'] as OnboardingSummary | undefined;
  const score = onboarding?.readiness.score;
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    throw new Error('Scan report is missing a valid onboarding readiness score.');
  }
  return score;
}

/**
 * Evaluates the configured GitHub Action failure policy independently from scanning.
 */
export function evaluateFailurePolicy(
  report: ScanReport,
  inputs: Pick<ActionInputs, 'failOn' | 'minReadinessScore'>,
): FailureEvaluation {
  if (inputs.failOn === 'never') {
    return { shouldFail: false };
  }

  if (inputs.failOn === 'warning') {
    const warningCount = report.findings.filter((f) => f.severity === 'warning').length;
    if (warningCount > 0) {
      return {
        shouldFail: true,
        reason: `Policy "warning" triggered: found ${warningCount} warning finding(s).`,
      };
    }
    return { shouldFail: false };
  }

  if (inputs.failOn === 'error') {
    const errorCount = report.findings.filter((f) => f.severity === 'error').length;
    if (errorCount > 0) {
      return {
        shouldFail: true,
        reason: `Policy "error" triggered: found ${errorCount} error finding(s).`,
      };
    }
    return { shouldFail: false };
  }

  const score = getReadinessScore(report);
  if (score < inputs.minReadinessScore) {
    return {
      shouldFail: true,
      reason: `Policy "readiness-score" triggered: score ${score}/100 is below minimum threshold ${inputs.minReadinessScore}.`,
    };
  }
  return { shouldFail: false };
}
