export interface DashboardLanguageStat {
  readonly language: string;
  readonly fileCount: number;
  readonly percentage: number;
}

export interface DashboardFrameworkIndicator {
  readonly name: string;
  readonly source: string;
  readonly evidence: string;
  readonly evidenceType?: 'dependency' | 'pep621-classifier' | 'package-identity' | 'workspace-dependency';
  readonly dependencyRole?: 'runtime' | 'dev' | 'peer' | 'optional' | 'group' | 'unclassified';
  readonly dependencyGroup?: string;
}

export interface DashboardBuildSystemLocation {
  readonly name: string;
  readonly path: string;
}

export interface DashboardStructureSummary {
  readonly topLevelDirectories: readonly string[];
  readonly topLevelFiles: readonly string[];
  readonly totalFiles: number;
  readonly totalDirectories: number;
  readonly maxDepthReached: number;
  readonly patterns: readonly string[];
}

export interface DashboardLanguagesSummary {
  readonly languages: readonly DashboardLanguageStat[];
  readonly totalRecognizedFiles: number;
  readonly primaryLanguage?: string;
  readonly primaryLanguageBasis?: 'source-directories' | 'all-files-fallback';
  readonly primaryLanguageNote?: string;
  readonly frameworks: readonly DashboardFrameworkIndicator[];
  readonly buildSystemIndicators: readonly string[];
  readonly buildSystemLocations?: readonly DashboardBuildSystemLocation[];
  readonly disclaimer: string;
}

export interface DashboardManifestSummary {
  readonly path: string;
  readonly ecosystem: string;
  readonly parseMode: string;
  readonly dependencyCount: number;
  readonly devDependencyCount: number;
  readonly dependencies: readonly string[];
  readonly devDependencies: readonly string[];
  readonly optionalDependencyCount?: number;
  readonly optionalDependencies?: readonly string[];
  readonly optionalDependencyGroups?: Readonly<Record<string, readonly string[]>>;
  readonly dependencyGroups?: Readonly<Record<string, readonly string[]>>;
  readonly truncatedNames: boolean;
  readonly parseError?: string;
}

export interface DashboardDependenciesSummary {
  readonly packageManagers: readonly string[];
  readonly manifests: readonly string[];
  readonly lockfiles: readonly string[];
  readonly ambiguousJsPackageManagers: boolean;
  readonly parsedManifests: readonly DashboardManifestSummary[];
}

export interface DashboardDocsSummary {
  readonly readme: boolean;
  readonly license: boolean;
  readonly contributing: boolean;
  readonly contributingPath?: string;
  readonly codeOfConduct: boolean;
  readonly security: boolean;
  readonly ciWorkflows: boolean;
  readonly tests: boolean;
  readonly envExample: boolean;
  readonly present: readonly string[];
  readonly missing: readonly string[];
}

export interface DashboardReadmeCheck {
  readonly id: string;
  readonly subject: string;
  readonly status: 'verified' | 'warning' | 'unverified' | 'missing';
  readonly message: string;
  readonly evidence?: string;
}

export interface DashboardReadmeSummary {
  readonly found: boolean;
  readonly path?: string;
  readonly title?: string;
  readonly description?: string;
  readonly sections: readonly string[];
  readonly installCommands: readonly string[];
  readonly devCommands: readonly string[];
  readonly buildCommands: readonly string[];
  readonly testCommands: readonly string[];
  readonly prerequisites: readonly string[];
  readonly envSetupMentioned: boolean;
  readonly contributionLinks: readonly string[];
  readonly externalLinks: readonly string[];
  readonly checks: readonly DashboardReadmeCheck[];
  readonly readError?: string;
  readonly disclaimer: string;
}

export interface DashboardRuntimeRequirement {
  readonly name: string;
  readonly versionHint?: string;
  readonly source: string;
}

export interface DashboardCommandEvidence {
  readonly kind: 'install' | 'dev' | 'build' | 'test';
  readonly command: string;
  readonly source: string;
  readonly classification: 'DIRECT' | 'INFERRED' | 'HEURISTIC' | 'UNKNOWN';
  readonly confidence: 'high' | 'medium' | 'low';
  readonly explanation: string;
}

export interface DashboardSetupSummary {
  readonly runtimes: readonly DashboardRuntimeRequirement[];
  readonly packageManagers: readonly string[];
  readonly ambiguousPackageManagers: boolean;
  readonly installCommand?: string;
  readonly devCommand?: string;
  readonly buildCommand?: string;
  readonly testCommand?: string;
  readonly commands?: readonly DashboardCommandEvidence[];
  readonly availableScripts: readonly string[];
  readonly envExamplePresent: boolean;
  readonly ciPresent: boolean;
  readonly evidenceNotes: readonly string[];
}

export interface DashboardContributionSummary {
  readonly contributingGuide: boolean;
  readonly contributingPath?: string;
  readonly codeOfConduct: boolean;
  readonly license: boolean;
  readonly issueTemplates: boolean;
  readonly pullRequestTemplate: boolean;
  readonly ciWorkflows: boolean;
  readonly testDirectory: boolean;
  readonly docsDirectory: boolean;
  readonly documentationPaths?: readonly string[];
  readonly installationDocPath?: string;
  readonly quickstartDocPath?: string;
  readonly availableResources: readonly string[];
  readonly missingOptional: readonly string[];
}

export interface DashboardRoadmapStep {
  readonly step: number;
  readonly title: string;
  readonly description: string;
  readonly available: boolean;
  readonly evidence?: string;
}

export interface DashboardReadinessDimension {
  readonly id: string;
  readonly name: string;
  readonly score: number;
  readonly maxScore: number;
  readonly status: 'complete' | 'partial' | 'missing' | 'needs-attention';
  readonly reasons: readonly string[];
}

export interface DashboardOnboardingReadiness {
  readonly score: number;
  readonly maxScore: number;
  readonly rubricVersion: string;
  readonly dimensions: readonly DashboardReadinessDimension[];
  readonly disclaimer: string;
}

export interface DashboardOnboardingSummary {
  readonly roadmap: readonly DashboardRoadmapStep[];
  readonly readiness: DashboardOnboardingReadiness;
}

export interface DashboardRepositoryMetadata {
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

export interface DashboardFinding {
  readonly id: string;
  readonly severity: 'info' | 'warning' | 'error';
  readonly category: string;
  readonly title: string;
  readonly message: string;
  readonly relativePath?: string;
  readonly recommendation?: string;
}

export interface DashboardScanWarning {
  readonly code: string;
  readonly relativePath: string;
  readonly message: string;
}

export interface DashboardScanLimitation {
  readonly code: string;
  readonly message: string;
}

export interface DashboardSourceInfo {
  readonly type: 'local' | 'github';
  readonly repositoryUrl?: string;
  readonly defaultBranch?: string;
  readonly requestedRef?: string;
  readonly resolvedCommitSha?: string;
  readonly resolvedTreeSha?: string;
  readonly scanTimestamp: string;
  readonly complete: boolean;
  readonly limitations: readonly DashboardScanLimitation[];
  readonly requestsMade?: number;
  readonly fallbackTraversalUsed?: boolean;
  readonly metadataFilesRetrieved?: number;
  readonly rateLimitRemaining?: number;
  readonly rateLimitReset?: string;
}

export interface DashboardScanStats {
  readonly filesScanned: number;
  readonly directoriesScanned: number;
  readonly symlinksSkipped: number;
  readonly ignoredDirectoriesSkipped: number;
  readonly sensitiveFilesSkipped: number;
  readonly warningsCount: number;
  readonly maxDepthReached: number;
  readonly durationMs: number;
}

/**
 * Compact ScanReport returned by POST /api/scan.
 * Deliberately excludes the raw file tree entries and never contains file contents or tokens.
 */
export interface DashboardScanReport {
  readonly schemaVersion: string;
  readonly rootPath: string;
  readonly scannedAt: string;
  readonly findings: readonly DashboardFinding[];
  readonly warnings: readonly DashboardScanWarning[];
  readonly stats: DashboardScanStats;
  readonly truncated: boolean;
  readonly truncationReason?: string;
  readonly source?: DashboardSourceInfo;
  readonly metadata: {
    readonly structure?: DashboardStructureSummary;
    readonly languages?: DashboardLanguagesSummary;
    readonly dependencies?: DashboardDependenciesSummary;
    readonly docs?: DashboardDocsSummary;
    readonly readme?: DashboardReadmeSummary;
    readonly setup?: DashboardSetupSummary;
    readonly contribution?: DashboardContributionSummary;
    readonly onboarding?: DashboardOnboardingSummary;
    readonly repository?: DashboardRepositoryMetadata;
  };
}

export interface RecentScanSummary {
  readonly id: string;
  readonly name: string;
  readonly repositoryUrl: string;
  readonly ref?: string;
  readonly score: number;
  readonly complete: boolean;
  readonly scannedAt: string;
  readonly report: DashboardScanReport;
}

export interface ScanApiErrorResponse {
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
}
