import { describe, expect, it } from 'vitest';
import {
  evaluateBenchmarkRows,
  renderMarkdownReport,
  resolveEvaluatedFields,
} from '../../scripts/run-accuracy-benchmark.mjs';
import {
  collectP32Provenance,
  evaluateP32Results,
  scoreEvidenceSets,
} from '../../scripts/run-p32-1-framework-evaluation.mjs';

describe('P32.1.1 — Benchmark Compatibility & Evidence-Aware Evaluator', () => {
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

  it('passes P30 stable-field lane when frameworks differ, while never reporting a framework score', () => {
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

  it('compares structured P32 framework evidence (name, source, type, role, group) and isolates categories', () => {
    const expectedFastApi = [
      { name: 'FastAPI', source: 'pyproject.toml', evidenceType: 'pep621-classifier' },
      { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'runtime' },
      { name: 'Flask', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'tests-no-mcp' },
    ];
    expect(scoreEvidenceSets(expectedFastApi, expectedFastApi).exact).toBe(true);

    // Role mismatch (Flask mislabeled as runtime) MUST fail!
    const wrongRole = [
      expectedFastApi[0],
      expectedFastApi[1],
      { name: 'Flask', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'runtime' },
    ];
    expect(scoreEvidenceSets(expectedFastApi, wrongRole).exact).toBe(false);

    const corpus = [
      {
        repo: 'fastapi/fastapi',
        sha: 'f'.repeat(40),
        ecosystem: 'python',
        evidenceCategory: 'framework-classifier',
      },
      {
        repo: 'psf/requests',
        sha: 'e'.repeat(40),
        ecosystem: 'python',
        evidenceCategory: 'negative-control',
      },
    ];
    const observed = new Map([
      [
        'fastapi/fastapi',
        { ok: true, complete: true, entriesScanned: 100, detectedFrameworks: expectedFastApi },
      ],
      [
        'psf/requests',
        { ok: true, complete: true, entriesScanned: 50, detectedFrameworks: [] },
      ],
    ]);

    const evaluated = evaluateP32Results(corpus, observed, {
      'fastapi/fastapi': expectedFastApi,
      'psf/requests': [],
    });
    expect(evaluated.summary.passed).toBe(true);
    expect(evaluated.metricsByCategory['framework-classifier'].detected).toBe(1);
    expect(evaluated.metricsByCategory['dependency-consumer'].detected).toBe(1); // Starlette only, NOT Flask group!
    expect(evaluated.metricsByCategory['negative-control'].falsePositives).toBe(0);

    const prov = collectP32Provenance(
      { corpusVersion: '1.1.0' },
      {
        scannerImplementationRevision: '1'.repeat(40),
        evaluationRunnerRevision: '2'.repeat(40),
        repositoryHeadRevision: '3'.repeat(40),
        runTimestamp: '2027-01-01T00:00:00.000Z',
      },
    );
    expect(prov.resultsVersion).toBe('2.0.0');
    expect(prov.scannerImplementationRevision).toBe('1'.repeat(40));
    expect(prov.evaluationRunnerRevision).toBe('2'.repeat(40));
  });
});
