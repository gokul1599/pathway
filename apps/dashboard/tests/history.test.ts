import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearRecentScans,
  HISTORY_STORAGE_KEY,
  loadRecentScans,
  MAX_RECENT_SCANS,
  saveRecentScan,
} from '@/lib/history';
import type { DashboardScanReport } from '@/types/dashboard';

function makeMockReport(repo: string, score: number, scannedAt: string): DashboardScanReport {
  return {
    schemaVersion: '1.0.0',
    rootPath: `https://github.com/${repo}`,
    scannedAt,
    findings: [],
    warnings: [],
    stats: {
      filesScanned: 5,
      directoriesScanned: 2,
      symlinksSkipped: 0,
      ignoredDirectoriesSkipped: 0,
      sensitiveFilesSkipped: 0,
      warningsCount: 0,
      maxDepthReached: 2,
      durationMs: 120,
    },
    truncated: false,
    source: {
      type: 'github',
      repositoryUrl: `https://github.com/${repo}`,
      defaultBranch: 'main',
      scanTimestamp: scannedAt,
      complete: true,
      limitations: [],
    },
    metadata: {
      repository: {
        fullName: repo,
        description: null,
        defaultBranch: 'main',
        visibility: 'public',
        archived: false,
        fork: false,
        htmlUrl: `https://github.com/${repo}`,
        primaryLanguage: 'TypeScript',
        createdAt: null,
        updatedAt: null,
      },
      onboarding: {
        roadmap: [],
        readiness: {
          score,
          maxScore: 100,
          rubricVersion: '1.0.0',
          dimensions: [],
          disclaimer: 'Static only',
        },
      },
    },
  };
}

describe('recent browser scan history', () => {
  const store = new Map<string, string>();
  const originalWindow = globalThis.window;

  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: originalWindow,
    });
  });

  it('caps history at 10 items, deduplicates same repo/ref, and clears cleanly', () => {
    for (let i = 0; i < 12; i += 1) {
      saveRecentScan(makeMockReport(`owner/repo-${i}`, 50 + i, `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`));
    }
    const items = loadRecentScans();
    expect(items).toHaveLength(MAX_RECENT_SCANS);
    expect(items[0]?.name).toBe('owner/repo-11');

    // Rescanning same repo replaces previous entry at top.
    saveRecentScan(makeMockReport('owner/repo-11', 99, '2026-02-01T00:00:00Z'));
    const updated = loadRecentScans();
    expect(updated).toHaveLength(MAX_RECENT_SCANS);
    expect(updated[0]?.score).toBe(99);

    clearRecentScans();
    expect(loadRecentScans()).toEqual([]);
  });

  it('handles malformed localStorage gracefully', () => {
    store.set(HISTORY_STORAGE_KEY, '{not-valid-json');
    expect(loadRecentScans()).toEqual([]);
  });
});
