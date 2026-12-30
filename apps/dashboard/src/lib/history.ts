import type { DashboardScanReport, RecentScanSummary } from '@/types/dashboard';

export const HISTORY_STORAGE_KEY = 'pathway.recent_scans.v1';
export const MAX_RECENT_SCANS = 10;

export interface SaveHistoryResult {
  readonly items: RecentScanSummary[];
  readonly warning?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidReport(value: unknown): value is DashboardScanReport {
  if (!isRecord(value)) return false;
  return (
    typeof value['schemaVersion'] === 'string' &&
    typeof value['rootPath'] === 'string' &&
    typeof value['scannedAt'] === 'string' &&
    Array.isArray(value['findings']) &&
    Array.isArray(value['warnings']) &&
    isRecord(value['stats']) &&
    isRecord(value['metadata'])
  );
}

export function extractRepoName(report: DashboardScanReport): string {
  const fullName = report.metadata.repository?.fullName;
  if (fullName && fullName.trim().length > 0) {
    return fullName;
  }
  const url = report.source?.repositoryUrl ?? report.rootPath;
  const parts = url.replace(/\/+$/, '').split('/');
  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }
  return url;
}

/**
 * Compacts bulky dependency-name arrays before storing in localStorage while
 * preserving exact counts and all sections needed to reopen a saved report.
 */
export function compactReportForStorage(report: DashboardScanReport): DashboardScanReport {
  const deps = report.metadata.dependencies;
  if (!deps) {
    return report;
  }
  return {
    ...report,
    metadata: {
      ...report.metadata,
      dependencies: {
        ...deps,
        parsedManifests: deps.parsedManifests.map((m) => ({
          ...m,
          dependencies: [],
          devDependencies: [],
          truncatedNames: m.dependencyCount > 0 || m.devDependencyCount > 0 || m.truncatedNames,
        })),
      },
    },
  };
}

export function buildRecentScanEntry(report: DashboardScanReport): RecentScanSummary {
  const compactReport = compactReportForStorage(report);
  const repositoryUrl = compactReport.source?.repositoryUrl ?? compactReport.rootPath;
  const ref = compactReport.source?.requestedRef ?? compactReport.source?.defaultBranch;
  const score = compactReport.metadata.onboarding?.readiness.score ?? 0;
  const complete = compactReport.source?.complete ?? !compactReport.truncated;
  const id = `${repositoryUrl}::${ref ?? 'default'}::${compactReport.scannedAt}`;

  return {
    id,
    name: extractRepoName(compactReport),
    repositoryUrl,
    ...(ref !== undefined ? { ref } : {}),
    score,
    complete,
    scannedAt: compactReport.scannedAt,
    report: compactReport,
  };
}

export function loadRecentScans(): RecentScanSummary[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: RecentScanSummary[] = [];
    for (const item of parsed) {
      if (
        isRecord(item) &&
        typeof item['id'] === 'string' &&
        typeof item['name'] === 'string' &&
        typeof item['repositoryUrl'] === 'string' &&
        typeof item['score'] === 'number' &&
        typeof item['complete'] === 'boolean' &&
        typeof item['scannedAt'] === 'string' &&
        isValidReport(item['report'])
      ) {
        valid.push(item as unknown as RecentScanSummary);
      }
      if (valid.length >= MAX_RECENT_SCANS) break;
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveRecentScan(report: DashboardScanReport): SaveHistoryResult {
  const entry = buildRecentScanEntry(report);
  const existing = loadRecentScans().filter(
    (item) => !(item.repositoryUrl === entry.repositoryUrl && (item.ref ?? '') === (entry.ref ?? '')),
  );
  const updated = [entry, ...existing].slice(0, MAX_RECENT_SCANS);

  if (typeof window === 'undefined') {
    return { items: updated };
  }

  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
    return { items: updated };
  } catch (error) {
    const isQuota =
      error instanceof Error &&
      (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return {
      items: updated,
      warning: isQuota
        ? 'Browser storage quota exceeded; this scan is shown now but could not be saved to recent history.'
        : 'Browser storage is unavailable; recent scan history could not be saved.',
    };
  }
}

export function clearRecentScans(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Gracefully ignore storage errors.
  }
}
