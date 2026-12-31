export interface ScanOptions {
  /** Maximum number of files to record before truncating the scan. */
  maxFiles?: number;
  /** Maximum directory depth relative to the repository root (root is 0). */
  maxDepth?: number;
  /** Maximum allowed size in bytes when reading an allowlisted metadata file. */
  maxFileSizeBytes?: number;
  /** Maximum wall-clock duration in milliseconds before truncating the scan. */
  maxDurationMs?: number;
  /** Additional directory names (case-insensitive) to skip during traversal. */
  ignoredDirectories?: readonly string[];
}

export interface ResolvedScanLimits {
  readonly maxFiles: number;
  readonly maxDepth: number;
  readonly maxFileSizeBytes: number;
  readonly maxDurationMs: number;
}

export type FileEntryType = 'file' | 'directory';

export interface FileEntry {
  /** POSIX-normalized path relative to the repository root. */
  readonly relativePath: string;
  /** Basename of the file or directory. */
  readonly name: string;
  /** Depth relative to the repository root (direct children have depth 1). */
  readonly depth: number;
  readonly type: FileEntryType;
  /** Byte size for regular files when available. */
  readonly sizeBytes?: number;
  /** Whether the file name is explicitly allowlisted for bounded metadata reads. */
  readonly isAllowedMetadata: boolean;
  /** Whether the file name matches sensitive/secret exclusion rules. */
  readonly isSensitive: boolean;
}

export type ScanWarningCode =
  | 'symlink_skipped'
  | 'permission_denied'
  | 'entry_unreadable'
  | 'sensitive_file_skipped'
  | 'path_outside_root'
  | 'limit_max_files'
  | 'limit_max_depth'
  | 'limit_max_duration'
  | 'analyzer_failed'
  | 'submodule_skipped'
  | 'remote_tree_truncated'
  | 'remote_limit_reached';

export interface ScanWarning {
  readonly code: ScanWarningCode;
  readonly relativePath: string;
  readonly message: string;
}

export type TruncationReason = 'max_files' | 'max_duration';

export interface ScanStats {
  readonly filesScanned: number;
  readonly directoriesScanned: number;
  readonly symlinksSkipped: number;
  readonly ignoredDirectoriesSkipped: number;
  readonly sensitiveFilesSkipped: number;
  readonly warningsCount: number;
  readonly maxDepthReached: number;
  readonly durationMs: number;
}

export interface WalkResult {
  readonly rootPath: string;
  readonly entries: readonly FileEntry[];
  readonly warnings: readonly ScanWarning[];
  readonly stats: ScanStats;
  readonly truncated: boolean;
  readonly truncationReason?: TruncationReason;
}

export type FindingSeverity = 'info' | 'warning' | 'error';

export type EvidenceClassification = 'DIRECT' | 'INFERRED' | 'HEURISTIC' | 'UNKNOWN';
export type EvidenceConfidence = 'high' | 'medium' | 'low';

export interface Finding {
  readonly id: string;
  readonly severity: FindingSeverity;
  readonly category: string;
  readonly title: string;
  readonly message: string;
  readonly relativePath?: string;
  readonly recommendation?: string;
}

export interface AnalyzerContext {
  readonly rootPath: string;
  readonly entries: readonly FileEntry[];
  readonly warnings: readonly ScanWarning[];
  readonly limits: ResolvedScanLimits;
  /** Metadata emitted by earlier analyzers in the pipeline (read-only view). */
  readonly previousMetadata?: Readonly<Record<string, unknown>>;
  /** Optional safe metadata reader override (used by remote GitHub scanning). */
  readonly readMetadataText?: (relativePath: string) => Promise<string>;
}

export interface AnalyzerResult {
  readonly findings: readonly Finding[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface Analyzer {
  readonly id: string;
  readonly name: string;
  analyze(context: AnalyzerContext): AnalyzerResult | Promise<AnalyzerResult>;
}

export interface ScanLimitation {
  readonly code: string;
  readonly message: string;
}

export interface ScanSourceInfo {
  readonly type: 'local' | 'github';
  readonly repositoryUrl?: string;
  readonly defaultBranch?: string;
  readonly requestedRef?: string;
  readonly resolvedCommitSha?: string;
  readonly resolvedTreeSha?: string;
  readonly scanTimestamp: string;
  readonly complete: boolean;
  readonly limitations: readonly ScanLimitation[];
  readonly requestsMade?: number;
  readonly fallbackTraversalUsed?: boolean;
  readonly metadataFilesRetrieved?: number;
  readonly rateLimitRemaining?: number;
  readonly rateLimitReset?: string;
}

export interface ScanReport {
  readonly schemaVersion: '1.0.0';
  readonly rootPath: string;
  readonly scannedAt: string;
  readonly entries: readonly FileEntry[];
  readonly findings: readonly Finding[];
  readonly warnings: readonly ScanWarning[];
  readonly stats: ScanStats;
  readonly truncated: boolean;
  readonly truncationReason?: TruncationReason;
  readonly source?: ScanSourceInfo;
  readonly metadata: Readonly<Record<string, unknown>>;
}
