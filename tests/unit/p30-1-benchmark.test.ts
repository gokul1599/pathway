import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyScanCompleteness,
  evaluateBenchmarkRows,
  OUTCOME_STATES,
  renderMarkdownReport,
  scoreSets,
  summarizeCounts,
  validateBenchmarkDefinition,
} from '../../scripts/run-accuracy-benchmark.mjs';

const BENCHMARK_PATH = path.resolve('benchmarks/p30-gold-benchmark.json');

function makeCompleteReport(sha: string, overrides: Record<string, unknown> = {}) {
  return {
    truncated: false,
    entries: [{ relativePath: 'package.json' }],
    source: {
      complete: true,
      limitations: [],
      resolvedCommitSha: sha,
    },
    ...overrides,
  };
}

describe('P30.1 / P30.1.1 — Benchmark Integrity & Completeness Gates', () => {
  it('validates the committed 25-repository v1.2.0 gold benchmark and regression separations', async () => {
    const def = JSON.parse(await fs.readFile(BENCHMARK_PATH, 'utf8'));
    expect(validateBenchmarkDefinition(def)).toBe(true);
    expect(def.repositories).toHaveLength(25);
    expect(def.securityRegressionCases).toHaveLength(2);
    expect(def.completenessRegressionCases).toHaveLength(1);

    const byRepo = new Map(def.repositories.map((r: { repo: string }) => [r.repo, r]));
    expect(byRepo.get('fastapi/fastapi').expected.frameworks).toEqual(['FastAPI']);
    expect(byRepo.get('vercel/commerce').expected.frameworks).toEqual(['Next.js', 'React']);
    expect(byRepo.get('vuejs/pinia').expected.frameworks).toEqual(['Vue']);
    expect(byRepo.get('encode/httpx').expected.manifests).toEqual(['pyproject.toml', 'requirements.txt']);
    expect(byRepo.get('spring-projects/spring-petclinic').expected.manifests).toEqual(['build.gradle', 'pom.xml']);
    expect(byRepo.get('clap-rs/clap').expected.lockfiles).toEqual(['Cargo.lock']);
    expect(byRepo.get('go-chi/chi').expected.lockfiles).toEqual([]);
    expect(byRepo.get('gorilla/mux').expected.lockfiles).toEqual([]);
    expect(byRepo.has('sveltejs/svelte')).toBe(false);
    expect(byRepo.has('vercel/next.js')).toBe(false);
    expect(byRepo.has('junit-team/junit5')).toBe(false);

    expect(def.completenessRegressionCases[0].repo).toBe('sveltejs/svelte');
    expect(def.completenessRegressionCases[0].trueGroundTruth.packageManagers).toEqual(['pnpm']);
    expect(def.completenessRegressionCases[0].trueGroundTruth.lockfiles).toEqual(['pnpm-lock.yaml']);
  });

  it('rejects wrong repo count, invalid SHAs, duplicate repos, unsupported fields, and missing evidence', () => {
    const validEntry = (idx: number, ecosystem = 'python') => ({
      repo: `org/repo-${idx}`,
      sha: idx.toString(16).padStart(40, '0'),
      ecosystem,
      expected: { primaryLanguage: 'Python', packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: [] },
      evidence: [{ field: 'lockfiles', path: 'uv.lock', type: 'tree-entry', note: 'Present at root.' }],
    });

    expect(() =>
      validateBenchmarkDefinition({ repositories: [validEntry(1)] }),
    ).toThrow(/exactly 25/);

    const base25 = [
      ...Array.from({ length: 5 }, (_, i) => validEntry(i + 1, 'python')),
      ...Array.from({ length: 5 }, (_, i) => validEntry(i + 6, 'js-ts')),
      ...Array.from({ length: 5 }, (_, i) => validEntry(i + 11, 'go')),
      ...Array.from({ length: 5 }, (_, i) => validEntry(i + 16, 'rust')),
      ...Array.from({ length: 5 }, (_, i) => validEntry(i + 21, 'java')),
    ];
    expect(validateBenchmarkDefinition({ repositories: base25 })).toBe(true);

    const dup = [...base25];
    dup[1] = { ...dup[1], repo: dup[0].repo.toUpperCase() };
    expect(() => validateBenchmarkDefinition({ repositories: dup })).toThrow(/Duplicate benchmark/);

    const badSha = [...base25];
    badSha[0] = { ...badSha[0], sha: 'main' };
    expect(() => validateBenchmarkDefinition({ repositories: badSha })).toThrow(/Invalid commit SHA/);

    const badField = [...base25];
    badField[0] = { ...badField[0], expected: { ...badField[0].expected, unsupportedField: true } };
    expect(() => validateBenchmarkDefinition({ repositories: badField })).toThrow(/Unsupported expected field/);

    const missingEvidence = [...base25];
    missingEvidence[0] = { ...missingEvidence[0], evidence: [] };
    expect(() => validateBenchmarkDefinition({ repositories: missingEvidence })).toThrow(/Missing evidence/);

    const missingLockfileAbsence = [...base25];
    missingLockfileAbsence[0] = {
      ...missingLockfileAbsence[0],
      expected: { ...missingLockfileAbsence[0].expected, lockfiles: [] },
      evidence: [{ field: 'manifests', path: 'pyproject.toml', type: 'tree-entry', note: 'Present.' }],
    };
    expect(() => validateBenchmarkDefinition({ repositories: missingLockfileAbsence })).toThrow(/lockfiles absence evidence/);
  });

  it('never treats missing completeness metadata or SHA mismatch as complete', () => {
    const sha = 'a'.repeat(40);
    const entry = { repo: 'org/repo', sha };

    expect(classifyScanCompleteness(entry, makeCompleteReport(sha)).complete).toBe(true);
    expect(classifyScanCompleteness(entry, { source: { complete: true, limitations: [], resolvedCommitSha: sha } }).complete).toBe(false);
    expect(classifyScanCompleteness(entry, { truncated: false, source: { limitations: [], resolvedCommitSha: sha } }).complete).toBe(false);
    expect(classifyScanCompleteness(entry, { truncated: false, source: { complete: true, resolvedCommitSha: sha } }).complete).toBe(false);
    expect(classifyScanCompleteness(entry, makeCompleteReport('b'.repeat(40))).complete).toBe(false);
    expect(classifyScanCompleteness(entry, makeCompleteReport(sha, { source: { complete: true, limitations: [{ code: 'max_tree_entries' }], resolvedCommitSha: sha } })).complete).toBe(false);
  });

  it('fails the gate and excludes metrics when report.truncated is true even if all fields match', () => {
    const sha = 'c'.repeat(40);
    const entries = [
      {
        repo: 'org/truncated-match',
        sha,
        expected: { primaryLanguage: 'TypeScript', packageManagers: ['pnpm'], manifests: ['package.json'], lockfiles: ['pnpm-lock.yaml'], frameworks: ['React'] },
      },
    ];
    const actualByRepo = new Map([
      [
        'org/truncated-match',
        {
          ok: true,
          report: makeCompleteReport(sha, {
            truncated: true,
            truncationReason: 'max_files',
            source: { complete: true, limitations: [], resolvedCommitSha: sha },
          }),
          actual: { primaryLanguage: ['TypeScript'], packageManagers: ['pnpm'], manifests: ['package.json'], lockfiles: ['pnpm-lock.yaml'], frameworks: ['React'] },
        },
      ],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo);
    expect(res.passed).toBe(false);
    expect(res.apiScanSuccessCount).toBe(1);
    expect(res.completeScanCount).toBe(0);
    expect(res.incompleteScanCount).toBe(1);
    expect(res.completeScanCoveragePct).toBe(0);
    expect(res.rows[0].status).toBe(OUTCOME_STATES.INCOMPLETE_SCAN);
    expect(res.summary.primaryLanguage.tp).toBe(0);
    expect(res.summary.frameworks.positiveExampleRepos).toBe(0);
  });

  it('fails the gate and excludes metrics when source.complete is false', () => {
    const sha = 'd'.repeat(40);
    const entries = [
      {
        repo: 'org/incomplete-source',
        sha,
        expected: { primaryLanguage: 'Python', packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: ['Flask'] },
      },
    ];
    const actualByRepo = new Map([
      [
        'org/incomplete-source',
        {
          ok: true,
          report: makeCompleteReport(sha, {
            truncated: false,
            source: { complete: false, limitations: [{ code: 'max_metadata_files' }], resolvedCommitSha: sha },
          }),
          actual: { primaryLanguage: ['Python'], packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: ['Flask'] },
        },
      ],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo);
    expect(res.passed).toBe(false);
    expect(res.incompleteScanCount).toBe(1);
    expect(res.completeScanCount).toBe(0);
    expect(res.rows[0].status).toBe(OUTCOME_STATES.INCOMPLETE_SCAN);
    expect(res.summary.frameworks.tp).toBe(0);
  });

  it('computes order-independent, deduplicated set scores and precision/recall/F1', () => {
    expect(scoreSets(['b', 'a', 'a'], ['a', 'b'])).toEqual({ tp: 2, fp: 0, fn: 0, exact: true });
    expect(scoreSets([], [])).toEqual({ tp: 0, fp: 0, fn: 0, exact: true });
    expect(scoreSets(['a', 'b'], ['b', 'c'])).toEqual({ tp: 1, fp: 1, fn: 1, exact: false });
    expect(summarizeCounts({ tp: 1, fp: 1, fn: 1, exact: 0, total: 2 })).toEqual({
      tp: 1,
      fp: 1,
      fn: 1,
      precision: 50,
      recall: 50,
      f1: 50,
      exactMatchRate: 0,
    });
  });

  it('separates SCAN_ERROR, INCOMPLETE_SCAN, DETECTION_MISMATCH, and PASS in reports', () => {
    const shaA = '1'.repeat(40);
    const shaB = '2'.repeat(40);
    const shaC = '3'.repeat(40);
    const shaD = '4'.repeat(40);
    const entries = [
      { repo: 'org/pass', sha: shaA, expected: { primaryLanguage: 'Python', packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: ['Flask'] } },
      { repo: 'org/mismatch', sha: shaB, expected: { primaryLanguage: 'Rust', packageManagers: ['Cargo'], manifests: ['Cargo.toml'], lockfiles: [], frameworks: [] } },
      { repo: 'org/incomplete', sha: shaC, expected: { primaryLanguage: 'TypeScript', packageManagers: ['pnpm'], manifests: ['package.json'], lockfiles: ['pnpm-lock.yaml'], frameworks: [] } },
      { repo: 'org/error', sha: shaD, expected: { primaryLanguage: 'Go', packageManagers: ['Go modules'], manifests: ['go.mod'], lockfiles: ['go.sum'], frameworks: [] } },
    ];
    const actualByRepo = new Map([
      ['org/pass', { ok: true, report: makeCompleteReport(shaA), actual: { primaryLanguage: ['Python'], packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: ['Flask'] } }],
      ['org/mismatch', { ok: true, report: makeCompleteReport(shaB), actual: { primaryLanguage: ['Go'], packageManagers: ['Cargo'], manifests: ['Cargo.toml'], lockfiles: [], frameworks: [] } }],
      ['org/incomplete', { ok: true, report: makeCompleteReport(shaC, { truncated: true, source: { complete: false, limitations: [{ code: 'max_tree_entries' }], resolvedCommitSha: shaC } }), actual: { primaryLanguage: ['TypeScript'], packageManagers: ['pnpm'], manifests: ['package.json'], lockfiles: [], frameworks: [] } }],
      ['org/error', { ok: false, error: 'timeout' }],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo);
    expect(res.passed).toBe(false);
    expect(res.apiScanSuccessCount).toBe(3);
    expect(res.completeScanCount).toBe(2);
    expect(res.incompleteScanCount).toBe(1);
    expect(res.scanErrorCount).toBe(1);
    expect(res.passCount).toBe(1);
    expect(res.detectionMismatchRepos).toBe(1);
    expect(res.completeScanCoveragePct).toBe(50);
    expect(res.summary.frameworks.positiveExampleRepos).toBe(1);
    expect(res.summary.frameworks.positiveFrameworkInstances).toBe(1);

    const md = renderMarkdownReport({ benchmarkVersion: '1.2.0', repositories: entries, securityRegressionCases: [], completenessRegressionCases: [] }, res, { scannerGitSha: 'abc1234' });
    expect(md).toContain('**FAIL**');
    expect(md).toContain('SCAN_ERROR');
    expect(md).toContain('INCOMPLETE_SCAN');
    expect(md).toContain('DETECTION_MISMATCH');
    expect(md).toContain('PASS');
    expect(md).toContain('abc1234');
    expect(md).toContain('1 positive repos (1 instances)');
  });
});
