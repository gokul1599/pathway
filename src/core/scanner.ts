import { defaultAnalyzers, runAnalyzers } from '../analyzers/index.js';
import { SCHEMA_VERSION, resolveScanLimits } from './constants.js';
import type { Analyzer, ScanOptions, ScanReport } from './types.js';
import { walkRepository } from '../fs/walker.js';

export interface ScanRepositoryOptions extends ScanOptions {
  /** Optional custom analyzer list (defaults to the standard Pathway analyzers). */
  analyzers?: readonly Analyzer[];
}

/**
 * Performs a read-only static scan of a local repository and returns a
 * consistent, serializable ScanReport.
 *
 * This function is completely independent of CLI output and never calls
 * console.log or process.exit.
 */
export async function scanRepository(
  inputPath: string,
  options: ScanRepositoryOptions = {},
): Promise<ScanReport> {
  const limits = resolveScanLimits(options);
  const walkResult = await walkRepository(inputPath, options);

  const analyzerResult = await runAnalyzers(
    {
      rootPath: walkResult.rootPath,
      entries: walkResult.entries,
      warnings: walkResult.warnings,
      limits,
    },
    options.analyzers ?? defaultAnalyzers,
  );

  const allWarnings = [...walkResult.warnings, ...analyzerResult.warnings];

  const scannedAt = new Date().toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    rootPath: walkResult.rootPath,
    scannedAt,
    entries: walkResult.entries,
    findings: analyzerResult.findings,
    warnings: allWarnings,
    stats: {
      ...walkResult.stats,
      warningsCount: allWarnings.length,
    },
    truncated: walkResult.truncated,
    ...(walkResult.truncationReason !== undefined
      ? { truncationReason: walkResult.truncationReason }
      : {}),
    source: {
      type: 'local',
      scanTimestamp: scannedAt,
      complete: !walkResult.truncated,
      limitations: walkResult.truncated
        ? [
            {
              code: walkResult.truncationReason ?? 'truncated',
              message: `Local scan stopped early due to ${walkResult.truncationReason ?? 'scan limit'}.`,
            },
          ]
        : [],
    },
    metadata: analyzerResult.metadata,
  };
}
