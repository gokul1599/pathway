import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_FIELDS,
  classifyRegressionStatus,
  classifyScanCompleteness,
  collectProvenance,
  evaluateBenchmarkRows,
  OUTCOME_STATES,
  REGRESSION_STATUSES,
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

function makeValidEvidence(sha: string) {
  return [
    {
      field: 'primaryLanguage',
      path: 'non-test source directories',
      type: 'language-count',
      note: 'Verified Python source files.',
      sourceSupport: `10 .py files at ${sha}.`,
    },
    {
      field: 'packageManagers',
      path: 'uv.lock',
      type: 'tree-entry',
      note: 'Expected uv.',
      sourceSupport: 'uv.lock present at root.',
    },
    {
      field: 'manifests',
      path: 'pyproject.toml',
      type: 'tree-entry',
      note: 'Expected pyproject.toml.',
      sourceSupport: 'pyproject.toml present at root.',
    },
    {
      field: 'lockfiles',
      path: 'uv.lock',
      type: 'tree-entry',
      note: 'Expected uv.lock.',
      sourceSupport: 'uv.lock present at root.',
    },
    {
      field: 'frameworks',
      path: 'pyproject.toml',
      type: 'supported-scope-absence',
      note: 'No supported framework indicators.',
      sourceSupport: 'Checked flask, django, fastapi.',
    },
  ];
}

function makeBase25() {
  const mk = (idx: number, ecosystem: string) => {
    const sha = idx.toString(16).padStart(40, '0');
    return {
      repo: `org/repo-${idx}`,
      sha,
      ecosystem,
      expected: {
        primaryLanguage: 'Python',
        packageManagers: ['uv'],
        manifests: ['pyproject.toml'],
        lockfiles: ['uv.lock'],
        frameworks: [] as string[],
      },
      evidence: makeValidEvidence(sha),
    };
  };
  return [
    ...Array.from({ length: 5 }, (_, i) => mk(i + 1, 'python')),
    ...Array.from({ length: 5 }, (_, i) => mk(i + 6, 'js-ts')),
    ...Array.from({ length: 5 }, (_, i) => mk(i + 11, 'go')),
    ...Array.from({ length: 5 }, (_, i) => mk(i + 16, 'rust')),
    ...Array.from({ length: 5 }, (_, i) => mk(i + 21, 'java')),
  ];
}

describe('P30.1 / P30.1.1 / P30.1.2 — Benchmark Integrity, Evidence & Provenance', () => {
  it('validates the committed 25-repository v1.3.0 gold benchmark with complete field-level evidence', async () => {
    const def = JSON.parse(await fs.readFile(BENCHMARK_PATH, 'utf8'));
    expect(validateBenchmarkDefinition(def)).toBe(true);
    expect(def.benchmarkVersion).toBe('1.3.0');
    expect(def.repositories).toHaveLength(25);
    expect(def.securityRegressionCases).toHaveLength(2);
    expect(def.completenessRegressionCases).toHaveLength(1);

    for (const repo of def.repositories) {
      const covered = new Set(repo.evidence.map((e: { field: string }) => e.field));
      for (const field of BENCHMARK_FIELDS) {
        expect(covered.has(field)).toBe(true);
      }
    }

    const byRepo = new Map(def.repositories.map((r: { repo: string }) => [r.repo, r]));
    expect(byRepo.get('fastapi/fastapi').expected.frameworks).toEqual(['FastAPI']);
    expect(byRepo.get('vercel/commerce').expected.frameworks).toEqual(['Next.js', 'React']);
    expect(byRepo.get('vuejs/pinia').expected.frameworks).toEqual(['Vue']);
    expect(byRepo.has('sveltejs/svelte')).toBe(false);
    expect(byRepo.has('vercel/next.js')).toBe(false);
    expect(byRepo.has('junit-team/junit5')).toBe(false);

    expect(def.securityRegressionCases[0].deterministicCoverage).toBe('unit-tested');
    expect(def.completenessRegressionCases[0].deterministicCoverage).toBe('mocked-integration');
  });

  for (const field of BENCHMARK_FIELDS) {
    it(`rejects benchmark definition missing evidence for "${field}"`, () => {
      const repos = makeBase25();
      repos[0] = {
        ...repos[0],
        evidence: repos[0].evidence.filter((e) => e.field !== field),
      };
      expect(() => validateBenchmarkDefinition({ repositories: repos })).toThrow(
        new RegExp(`Missing required evidence for field "${field}"`),
      );
    });
  }

  it('rejects unsupported evidence types, invalid paths, missing sourceSupport, and missing absence evidence', () => {
    const base = makeBase25();

    const badType = [...base];
    badType[0] = {
      ...badType[0],
      evidence: badType[0].evidence.map((e) =>
        e.field === 'manifests' ? { ...e, type: 'guess' } : e,
      ),
    };
    expect(() => validateBenchmarkDefinition({ repositories: badType })).toThrow(
      /Unsupported evidence type/,
    );

    const badPath = [...base];
    badPath[0] = {
      ...badPath[0],
      evidence: badPath[0].evidence.map((e) =>
        e.field === 'manifests' ? { ...e, path: '  \n ' } : e,
      ),
    };
    expect(() => validateBenchmarkDefinition({ repositories: badPath })).toThrow(
      /Invalid evidence path/,
    );

    const noSupport = [...base];
    noSupport[0] = {
      ...noSupport[0],
      evidence: noSupport[0].evidence.map((e) =>
        e.field === 'manifests' ? { ...e, sourceSupport: '' } : e,
      ),
    };
    expect(() => validateBenchmarkDefinition({ repositories: noSupport })).toThrow(
      /Missing evidence sourceSupport/,
    );

    const missingAbsence = [...base];
    missingAbsence[0] = {
      ...missingAbsence[0],
      expected: { ...missingAbsence[0].expected, lockfiles: [] },
      evidence: missingAbsence[0].evidence.map((e) =>
        e.field === 'lockfiles' ? { ...e, type: 'tree-entry' } : e,
      ),
    };
    expect(() => validateBenchmarkDefinition({ repositories: missingAbsence })).toThrow(
      /Missing explicit absence evidence/,
    );
  });

  it('classifies regression execution statuses explicitly and never fakes live execution', () => {
    expect(classifyRegressionStatus(undefined)).toBe(REGRESSION_STATUSES.NOT_EXECUTED);
    expect(classifyRegressionStatus({})).toBe(REGRESSION_STATUSES.NOT_EXECUTED);
    expect(classifyRegressionStatus({ executionStatus: 'unknown' })).toBe(
      REGRESSION_STATUSES.NOT_EXECUTED,
    );
    expect(classifyRegressionStatus({ executionStatus: 'unit-tested' })).toBe(
      REGRESSION_STATUSES.UNIT_TESTED,
    );
    expect(classifyRegressionStatus({ executionStatus: 'mocked-integration' })).toBe(
      REGRESSION_STATUSES.MOCKED_INTEGRATION,
    );
    expect(classifyRegressionStatus({ executionStatus: 'live-pinned-repo' })).toBe(
      REGRESSION_STATUSES.LIVE_PINNED_REPO,
    );
  });

  it('records separate scanner and benchmark runner revisions in provenance and markdown reports', () => {
    const provenance = collectProvenance(
      { benchmarkVersion: '1.3.0' },
      {
        scannerImplementationRevision: '1111111111111111111111111111111111111111',
        benchmarkRunnerRevision: '2222222222222222222222222222222222222222',
        repositoryHeadRevision: '3333333333333333333333333333333333333333',
        runTimestamp: '2027-01-01T00:00:00.000Z',
      },
    );
    expect(provenance.scannerImplementationRevision).toBe('1111111111111111111111111111111111111111');
    expect(provenance.benchmarkRunnerRevision).toBe('2222222222222222222222222222222222222222');
    expect(provenance.repositoryHeadRevision).toBe('3333333333333333333333333333333333333333');

    const md = renderMarkdownReport(
      {
        benchmarkVersion: '1.3.0',
        repositories: [],
        securityRegressionCases: [
          {
            repo: 'vercel/next.js',
            sha: 'a'.repeat(40),
            expectedOutcome: 'blocked',
            deterministicCoverage: 'unit-tested',
          },
        ],
        completenessRegressionCases: [
          {
            repo: 'sveltejs/svelte',
            sha: 'b'.repeat(40),
            expectedOutcome: 'incomplete',
            expectedLimitation: 'max_tree_entries',
            deterministicCoverage: 'mocked-integration',
          },
        ],
      },
      evaluateBenchmarkRows([], new Map()),
      { ...provenance, regressionResults: { security: [], completeness: [] } },
    );
    expect(md).toContain('Scanner implementation revision');
    expect(md).toContain('1111111111111111111111111111111111111111');
    expect(md).toContain('Benchmark runner revision');
    expect(md).toContain('2222222222222222222222222222222222222222');
    expect(md).toContain('`not-executed`');
    expect(md).toContain('`unit-tested`');
    expect(md).toContain('`mocked-integration`');
  });

  it('fails the gate and excludes metrics on truncated or incomplete scans', () => {
    const sha = 'c'.repeat(40);
    const entries = [
      {
        repo: 'org/truncated',
        sha,
        expected: {
          primaryLanguage: 'TypeScript',
          packageManagers: ['pnpm'],
          manifests: ['package.json'],
          lockfiles: ['pnpm-lock.yaml'],
          frameworks: ['React'],
        },
      },
    ];
    const actualByRepo = new Map([
      [
        'org/truncated',
        {
          ok: true,
          report: makeCompleteReport(sha, { truncated: true, truncationReason: 'max_files' }),
          actual: {
            primaryLanguage: ['TypeScript'],
            packageManagers: ['pnpm'],
            manifests: ['package.json'],
            lockfiles: ['pnpm-lock.yaml'],
            frameworks: ['React'],
          },
        },
      ],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo);
    expect(res.passed).toBe(false);
    expect(res.incompleteScanCount).toBe(1);
    expect(res.completeScanCount).toBe(0);
    expect(res.rows[0].status).toBe(OUTCOME_STATES.INCOMPLETE_SCAN);
    expect(res.summary.primaryLanguage.tp).toBe(0);
    expect(classifyScanCompleteness({ repo: 'org/x', sha }, { source: { complete: true, limitations: [], resolvedCommitSha: sha } }).complete).toBe(false);
    expect(scoreSets(['b', 'a', 'a'], ['a', 'b'])).toEqual({ tp: 2, fp: 0, fn: 0, exact: true });
    expect(summarizeCounts({ tp: 1, fp: 1, fn: 1, exact: 0, total: 2 }).f1).toBe(50);
  });
});
