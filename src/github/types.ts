export interface ParsedGitHubRepoUrl {
  readonly owner: string;
  readonly repo: string;
  readonly canonicalUrl: string;
}

export interface GitHubRepositoryMetadata {
  readonly fullName: string;
  readonly description: string | null;
  readonly defaultBranch: string;
  readonly visibility: string | null;
  readonly archived: boolean;
  readonly fork: boolean;
  readonly htmlUrl: string;
  readonly primaryLanguage: string | null;
  readonly createdAt: string | null;
  readonly updatedAt: string | null;
}

export interface GitHubRateLimitInfo {
  readonly limit?: number;
  readonly remaining?: number;
  readonly resetAt?: string;
}

export interface RemoteScanLimits {
  readonly maxTreeEntries: number;
  readonly maxDirectoriesVisited: number;
  readonly maxMetadataFiles: number;
  readonly maxFileSizeBytes: number;
  readonly maxTotalMetadataBytes: number;
  readonly maxRequests: number;
  readonly requestTimeoutMs: number;
  readonly maxDurationMs: number;
  readonly maxResponseSizeBytes: number;
  readonly maxRetries: number;
}

export const DEFAULT_REMOTE_SCAN_LIMITS: RemoteScanLimits = Object.freeze({
  maxTreeEntries: 10_000,
  maxDirectoriesVisited: 100,
  maxMetadataFiles: 20,
  maxFileSizeBytes: 256 * 1024, // 256 KB
  maxTotalMetadataBytes: 1 * 1024 * 1024, // 1 MB
  maxRequests: 120,
  requestTimeoutMs: 15_000, // 15 seconds
  maxDurationMs: 30_000, // 30 seconds
  maxResponseSizeBytes: 5 * 1024 * 1024, // 5 MB
  maxRetries: 2,
});

export interface RemoteTreeEntry {
  readonly path: string;
  readonly mode: string;
  readonly type: 'blob' | 'tree' | 'commit';
  readonly sha: string;
  readonly size?: number;
}

export interface RemoteScanOptions {
  /** Optional branch, tag, or commit SHA to scan instead of the default branch. */
  ref?: string;
  /** Optional token override for tests; CLI uses process.env.GITHUB_TOKEN only. */
  token?: string;
  /** Optional fetch implementation override for deterministic offline testing. */
  fetchImpl?: typeof fetch;
  /** Optional limit overrides (clamped to safe conservative bounds). */
  limits?: Partial<RemoteScanLimits>;
}
