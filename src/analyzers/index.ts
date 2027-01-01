import type { Analyzer, AnalyzerContext, Finding, ScanWarning } from '../core/types.js';
import { contributionAnalyzer } from './contribution.js';
import { dependenciesAnalyzer } from './dependencies.js';
import { docsAnalyzer } from './docs.js';
import { languagesAnalyzer } from './languages.js';
import { onboardingAnalyzer } from './onboarding.js';
import { readmeAnalyzer } from './readme.js';
import { setupAnalyzer } from './setup.js';
import { structureAnalyzer } from './structure.js';

export { structureAnalyzer } from './structure.js';
export { languagesAnalyzer } from './languages.js';
export { dependenciesAnalyzer } from './dependencies.js';
export { docsAnalyzer } from './docs.js';
export { readmeAnalyzer } from './readme.js';
export { setupAnalyzer } from './setup.js';
export { contributionAnalyzer } from './contribution.js';
export { onboardingAnalyzer } from './onboarding.js';

export type { StructureSummary } from './structure.js';
export type {
  LanguageStat,
  FrameworkEvidenceType,
  FrameworkDependencyRole,
  FrameworkIndicator,
  LanguagesSummary,
} from './languages.js';
export type { ManifestSummary, DependenciesSummary } from './dependencies.js';
export type { DocsSummary } from './docs.js';
export type { VerificationStatus, ReadmeVerificationCheck, ReadmeSummary } from './readme.js';
export type { RuntimeRequirement, SetupSummary } from './setup.js';
export type { ContributionSummary } from './contribution.js';
export type {
  RoadmapStep,
  DimensionStatus,
  ReadinessDimension,
  OnboardingReadiness,
  OnboardingSummary,
} from './onboarding.js';

/**
 * Default analyzer pipeline in deterministic dependency order.
 * Later analyzers (setup, contribution, onboarding) read earlier metadata
 * via context.previousMetadata to avoid duplicating analysis work.
 */
export const defaultAnalyzers: readonly Analyzer[] = [
  structureAnalyzer,
  languagesAnalyzer,
  dependenciesAnalyzer,
  docsAnalyzer,
  readmeAnalyzer,
  setupAnalyzer,
  contributionAnalyzer,
  onboardingAnalyzer,
];

export interface RunAnalyzersResult {
  readonly findings: Finding[];
  readonly metadata: Record<string, unknown>;
  readonly warnings: ScanWarning[];
}

/**
 * Executes analyzers in deterministic order.
 * Failures in an individual analyzer are captured as structured warnings
 * so they do not abort the rest of the scan.
 */
export async function runAnalyzers(
  context: AnalyzerContext,
  analyzers: readonly Analyzer[] = defaultAnalyzers,
): Promise<RunAnalyzersResult> {
  const findings: Finding[] = [];
  const metadata: Record<string, unknown> = {};
  const warnings: ScanWarning[] = [];

  for (const analyzer of analyzers) {
    try {
      const result = await analyzer.analyze({
        ...context,
        previousMetadata: metadata,
      });
      findings.push(...result.findings);
      if (result.metadata !== undefined) {
        Object.assign(metadata, result.metadata);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      warnings.push({
        code: 'analyzer_failed',
        relativePath: '.',
        message: `Analyzer "${analyzer.id}" failed: ${reason}`,
      });
    }
  }

  return { findings, metadata, warnings };
}
