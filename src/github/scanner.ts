import { defaultAnalyzers, runAnalyzers } from '../analyzers/index.js';
import { DEFAULT_SCAN_LIMITS, SCHEMA_VERSION } from '../core/constants.js';
import type { ScanReport } from '../core/types.js';
import { GitHubApiClient } from './client.js';
import { createRemoteMetadataReader } from './reader.js';
import { discoverRemoteTree } from './tree.js';
import { DEFAULT_REMOTE_SCAN_LIMITS } from './types.js';
import type { RemoteScanLimits, RemoteScanOptions } from './types.js';
import { parseGitHubRepoUrl } from './url.js';

function resolveRemoteLimits(overrides?: Partial<RemoteScanLimits>): RemoteScanLimits {
  if (!overrides) {
    return DEFAULT_REMOTE_SCAN_LIMITS;
  }
  const clamp = (value: number | undefined, fallback: number, max: number): number => {
    if (value === undefined || !Number.isFinite(value)) return fallback;
    const normalized = Math.floor(value);
    if (normalized < 1) return fallback;
    return Math.min(normalized, max);
  };
  return {
    maxTreeEntries: clamp(overrides.maxTreeEntries, DEFAULT_REMOTE_SCAN_LIMITS.maxTreeEntries, 100_000),
    maxDirectoriesVisited: clamp(
      overrides.maxDirectoriesVisited,
      DEFAULT_REMOTE_SCAN_LIMITS.maxDirectoriesVisited,
      1_000,
    ),
    maxMetadataFiles: clamp(overrides.maxMetadataFiles, DEFAULT_REMOTE_SCAN_LIMITS.maxMetadataFiles, 100),
    maxFileSizeBytes: clamp(
      overrides.maxFileSizeBytes,
      DEFAULT_REMOTE_SCAN_LIMITS.maxFileSizeBytes,
      2 * 1024 * 1024,
    ),
    maxTotalMetadataBytes: clamp(
      overrides.maxTotalMetadataBytes,
      DEFAULT_REMOTE_SCAN_LIMITS.maxTotalMetadataBytes,
      10 * 1024 * 1024,
    ),
    maxRequests: clamp(overrides.maxRequests, DEFAULT_REMOTE_SCAN_LIMITS.maxRequests, 500),
    requestTimeoutMs: clamp(
      overrides.requestTimeoutMs,
      DEFAULT_REMOTE_SCAN_LIMITS.requestTimeoutMs,
      60_000,
    ),
    maxDurationMs: clamp(overrides.maxDurationMs, DEFAULT_REMOTE_SCAN_LIMITS.maxDurationMs, 120_000),
    maxResponseSizeBytes: clamp(
      overrides.maxResponseSizeBytes,
      DEFAULT_REMOTE_SCAN_LIMITS.maxResponseSizeBytes,
      20 * 1024 * 1024,
    ),
    maxRetries: clamp(overrides.maxRetries, DEFAULT_REMOTE_SCAN_LIMITS.maxRetries, 5),
  };
}

/**
 * Performs a read-only static scan of a remote GitHub repository via the REST API,
 * reusing the exact same Pathway analyzer pipeline as local scans.
 */
export async function scanGitHubRepository(
  repoUrl: string,
  options: RemoteScanOptions = {},
): Promise<ScanReport> {
  const parsed = parseGitHubRepoUrl(repoUrl);
  const limits = resolveRemoteLimits(options.limits);
  const token = options.token ?? process.env['GITHUB_TOKEN'];

  const client = new GitHubApiClient({
    limits,
    ...(token !== undefined ? { token } : {}),
    ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
  });

  const repoMeta = await client.getRepository(parsed.owner, parsed.repo);
  const requestedRef = options.ref?.trim() || undefined;
  const targetRef = requestedRef ?? repoMeta.defaultBranch;
  const { commitSha, treeSha } = await client.resolveCommit(parsed.owner, parsed.repo, targetRef);

  const treeResult = await discoverRemoteTree(client, parsed.owner, parsed.repo, treeSha, limits);

  const remoteReader = createRemoteMetadataReader(
    client,
    parsed.owner,
    parsed.repo,
    commitSha,
    treeResult.entries,
    limits,
  );

  const analyzerResult = await runAnalyzers(
    {
      rootPath: parsed.canonicalUrl,
      entries: treeResult.entries,
      warnings: treeResult.warnings,
      limits: {
        ...DEFAULT_SCAN_LIMITS,
        maxFileSizeBytes: limits.maxFileSizeBytes,
      },
      readMetadataText: (relPath) => remoteReader.readText(relPath),
    },
    defaultAnalyzers,
  );

  const allWarnings = [...treeResult.warnings, ...analyzerResult.warnings];
  const allLimitations = [...treeResult.limitations, ...remoteReader.getLimitations()];
  const scannedAt = new Date().toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    rootPath: parsed.canonicalUrl,
    scannedAt,
    entries: treeResult.entries,
    findings: analyzerResult.findings,
    warnings: allWarnings,
    stats: {
      ...treeResult.stats,
      warningsCount: allWarnings.length,
    },
    truncated: treeResult.truncated,
    ...(treeResult.truncationReason !== undefined
      ? { truncationReason: treeResult.truncationReason }
      : {}),
    source: {
      type: 'github',
      repositoryUrl: repoMeta.htmlUrl,
      defaultBranch: repoMeta.defaultBranch,
      ...(requestedRef !== undefined ? { requestedRef } : {}),
      resolvedCommitSha: commitSha,
      resolvedTreeSha: treeSha,
      scanTimestamp: scannedAt,
      complete: treeResult.complete && remoteReader.getLimitations().length === 0,
      limitations: allLimitations,
      requestsMade: client.requestsMade,
      fallbackTraversalUsed: treeResult.fallbackTraversalUsed,
      metadataFilesRetrieved: remoteReader.getFilesRetrieved(),
      ...(client.rateLimit.remaining !== undefined
        ? { rateLimitRemaining: client.rateLimit.remaining }
        : {}),
      ...(client.rateLimit.resetAt !== undefined ? { rateLimitReset: client.rateLimit.resetAt } : {}),
    },
    metadata: {
      ...analyzerResult.metadata,
      repository: repoMeta,
    },
  };
}
