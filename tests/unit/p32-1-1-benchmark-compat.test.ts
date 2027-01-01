import { describe, expect, it } from 'vitest';
import {
  evaluateBenchmarkRows,
  renderMarkdownReport,
  resolveEvaluatedFields,
} from '../../scripts/run-accuracy-benchmark.mjs';
import {
  collectP32Provenance,
  COVERAGE_STATUSES,
  evaluateP32Results,
  scoreEvidenceSets,
} from '../../scripts/run-p32-1-framework-evaluation.mjs';

describe('P32.1.1 / P32.1.2 — Benchmark Compatibility & Strict Evidence Evaluator', () => {
  it('supports explicit P30 field selection and transparently reports skipped fields', () => {
    const scope = resolveEvaluatedFields([
      'primaryLanguage',
      'packageManagers',
      'manifests',
      'lockfiles',
    ]);
    expect(scope.evaluatedFields).toEqual([
      'primaryLanguage',
      'packageManagers',
      'manifests',
      'lockfiles',
    ]);
    expect(scope.skippedFields).toEqual(['frameworks']);
    expect(() => resolveEvaluatedFields(['unknownField'])).toThrow(/Unsupported benchmark field/);
  });

  it('passes P30 stable-field lane when frameworks differ without reporting a framework score', () => {
    const sha = 'a'.repeat(40);
    const entries = [
      {
        repo: 'fastapi/fastapi',
        sha,
        expected: {
          primaryLanguage: 'Python',
          packageManagers: ['uv'],
          manifests: ['pyproject.toml'],
          lockfiles: ['uv.lock'],
          frameworks: ['FastAPI'],
        },
      },
    ];
    const actualByRepo = new Map([
      [
        'fastapi/fastapi',
        {
          ok: true,
          report: {
            truncated: false,
            entries: [],
            source: { complete: true, limitations: [], resolvedCommitSha: sha },
          },
          actual: {
            primaryLanguage: ['Python'],
            packageManagers: ['uv'],
            manifests: ['pyproject.toml'],
            lockfiles: ['uv.lock'],
            frameworks: ['FastAPI', 'Flask', 'Starlette'],
          },
        },
      ],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo, {
      fields: ['primaryLanguage', 'packageManagers', 'manifests', 'lockfiles'],
    });
    expect(res.passed).toBe(true);
    expect(res.skippedFields).toEqual(['frameworks']);
    expect(res.summary.frameworks).toBeUndefined();

    const md = renderMarkdownReport(
      { benchmarkVersion: '1.3.0', repositories: entries, securityRegressionCases: [] },
      res,
    );
    expect(md).toContain('Skipped fields (NOT evaluated or reported as passing)');
    expect(md).toContain('`frameworks`');
  });

  it('enforces exact evidence tuple matching including Litestar group names (no permissive fallback)', () => {
    const expectedLitestar = [
      { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'package-identity', category: 'package-self-identity' },
      { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'dev', category: 'dependency-consumer' },
      { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'dev', category: 'dependency-consumer' },
    ];
    expect(scoreEvidenceSets(expectedLitestar, expectedLitestar).exact).toBe(true);

    // Wrong group name MUST fail strict matching.
    const wrongGroup = [
      expectedLitestar[0],
      { ...expectedLitestar[1], dependencyGroup: 'docs' },
      expectedLitestar[2],
    ];
    expect(scoreEvidenceSets(expectedLitestar, wrongGroup).exact).toBe(false);

    const evaluated = evaluateP32Results(
      [{ repo: 'litestar-org/litestar', sha: '1'.repeat(40), ecosystem: 'python', evidenceCategory: 'package-self-identity' }],
      new Map([['litestar-org/litestar', { ok: true, complete: true, entriesScanned: 10, detectedFrameworks: wrongGroup }]]),
      { 'litestar-org/litestar': expectedLitestar },
      {},
    );
    expect(evaluated.summary.evidenceRegressionStatus).toBe('FAIL');
    expect(evaluated.summary.evidenceMismatches).toBe(1);
  });

  it('derives metrics dynamically, separates regression PASS from known gaps, and reconciles totals', () => {
    const corpus = [
      { repo: 'org/app', sha: 'a'.repeat(40), ecosystem: 'python', evidenceCategory: 'dependency-consumer' },
      { repo: 'org/spring', sha: 'b'.repeat(40), ecosystem: 'java', evidenceCategory: 'dependency-consumer' },
      { repo: 'org/clean', sha: 'c'.repeat(40), ecosystem: 'go', evidenceCategory: 'negative-control' },
    ];
    const expectedMap = {
      'org/app': [
        { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
      ],
      'org/spring': [],
      'org/clean': [],
    };
    const gapMap = {
      'org/spring': [
        { name: 'Spring Boot', source: 'pom.xml', evidenceType: 'dependency', category: 'dependency-consumer', reason: 'Deferred' },
      ],
    };
    const observed = new Map([
      ['org/app', { ok: true, complete: true, entriesScanned: 20, detectedFrameworks: expectedMap['org/app'] }],
      ['org/spring', { ok: true, complete: true, entriesScanned: 30, detectedFrameworks: [] }],
      ['org/clean', { ok: true, complete: true, entriesScanned: 10, detectedFrameworks: [] }],
    ]);

    const res = evaluateP32Results(corpus, observed, expectedMap, gapMap);
    expect(res.summary.evidenceRegressionStatus).toBe('PASS');
    expect(res.summary.detectionCoverageStatus).toBe(COVERAGE_STATUSES.PARTIALLY_IMPLEMENTED);
    expect(res.summary.totalExpected).toBe(2);
    expect(res.summary.totalDetected).toBe(1);
    expect(res.summary.totalKnownGaps).toBe(1);
    expect(res.metricsByCategory['dependency-consumer'].detected).toBe(1);
    expect(res.metricsByCategory['dependency-consumer'].knownGaps).toBe(1);
    expect(res.metricsByCategory['dependency-consumer'].recallImplementedPct).toBe(100);
    expect(res.metricsByCategory['dependency-consumer'].recallTotalPct).toBe(50);
    expect(res.roleCounts.runtime).toBe(1);
  });

  it('fails regression on unexpected runtime dep or negative-control false positive and excludes incomplete scans', () => {
    const corpus = [
      { repo: 'org/clean', sha: '1'.repeat(40), ecosystem: 'js-ts', evidenceCategory: 'negative-control' },
      { repo: 'org/partial', sha: '2'.repeat(40), ecosystem: 'js-ts', evidenceCategory: 'dependency-consumer' },
    ];
    const observed = new Map([
      [
        'org/clean',
        {
          ok: true,
          complete: true,
          entriesScanned: 10,
          detectedFrameworks: [{ name: 'Express', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime' }],
        },
      ],
      [
        'org/partial',
        {
          ok: true,
          complete: false,
          limitations: ['max_tree_entries'],
          detectedFrameworks: [],
        },
      ],
    ]);

    const res = evaluateP32Results(
      corpus,
      observed,
      { 'org/clean': [], 'org/partial': [{ name: 'React', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' }] },
      {},
    );
    expect(res.summary.evidenceRegressionStatus).toBe('FAIL');
    expect(res.summary.incompleteScans).toBe(1);
    expect(res.metricsByCategory['negative-control'].falsePositives).toBe(1);
    expect(res.metricsByCategory['dependency-consumer'].detected).toBe(0);

    const prov = collectP32Provenance(
      { corpusVersion: '1.1.0' },
      {
        scannerImplementationRevision: '1'.repeat(40),
        evaluationRunnerRevision: '2'.repeat(40),
        repositoryHeadRevision: '3'.repeat(40),
        runTimestamp: '2027-01-01T00:00:00.000Z',
      },
    );
    expect(prov.resultsVersion).toBe('3.0.0');
  });
});
