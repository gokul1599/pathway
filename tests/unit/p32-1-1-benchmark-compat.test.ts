import fs from 'node:fs/promises';
import path from 'node:path';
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
  EXPECTED_P32_EVIDENCE,
  KNOWN_GAP_EVIDENCE,
  scoreEvidenceSets,
  validateP32EvaluationContracts,
} from '../../scripts/run-p32-1-framework-evaluation.mjs';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);

describe('P32.1.1 / P32.1.2 / P32.1.2.1 — Evaluator Contract Hardening', () => {
  it('validates the committed 24-repo corpus against EXPECTED_P32_EVIDENCE and KNOWN_GAP_EVIDENCE', async () => {
    const corpus = JSON.parse(
      await fs.readFile(path.resolve('benchmarks/p32-detection-coverage-corpus.json'), 'utf8'),
    );
    expect(corpus.repositories).toHaveLength(24);
    expect(
      validateP32EvaluationContracts(corpus.repositories, EXPECTED_P32_EVIDENCE, KNOWN_GAP_EVIDENCE),
    ).toBe(true);
  });

  it('rejects missing expected-map entry while allowing explicit empty array', () => {
    const corpus = [
      { repo: 'org/clean', sha: SHA_A, ecosystem: 'go', evidenceCategory: 'negative-control' },
    ];
    expect(() => validateP32EvaluationContracts(corpus, {}, {})).toThrow(
      /Missing explicit EXPECTED_P32_EVIDENCE entry/,
    );
    expect(validateP32EvaluationContracts(corpus, { 'org/clean': [] }, {})).toBe(true);
  });

  it('rejects unexpected expected-map keys and unknown known-gap keys', () => {
    const corpus = [
      { repo: 'org/a', sha: SHA_A, ecosystem: 'go', evidenceCategory: 'negative-control' },
    ];
    expect(() =>
      validateP32EvaluationContracts(corpus, { 'org/a': [], 'org/extra': [] }, {}),
    ).toThrow(/Unexpected EXPECTED_P32_EVIDENCE key/);
    expect(() =>
      validateP32EvaluationContracts(corpus, { 'org/a': [] }, { 'org/missing': [] }),
    ).toThrow(/Known-gap repository key does not exist/);
  });

  it('rejects invalid SHA, invalid repo identifier, and duplicate corpus repository', () => {
    expect(() =>
      validateP32EvaluationContracts(
        [{ repo: 'org/a', sha: 'main', ecosystem: 'go', evidenceCategory: 'negative-control' }],
        { 'org/a': [] },
        {},
      ),
    ).toThrow(/Invalid pinned commit SHA/);

    expect(() =>
      validateP32EvaluationContracts(
        [{ repo: 'invalid-slug', sha: SHA_A, ecosystem: 'go', evidenceCategory: 'negative-control' }],
        { 'invalid-slug': [] },
        {},
      ),
    ).toThrow(/Invalid repository slug/);

    expect(() =>
      validateP32EvaluationContracts(
        [
          { repo: 'org/a', sha: SHA_A, ecosystem: 'go', evidenceCategory: 'negative-control' },
          { repo: 'ORG/A', sha: SHA_B, ecosystem: 'go', evidenceCategory: 'negative-control' },
        ],
        { 'org/a': [], 'ORG/A': [] },
        {},
      ),
    ).toThrow(/Duplicate corpus repository/);
  });

  it('rejects duplicate expected tuples, duplicate gap tuples, and implemented/gap overlap', () => {
    const corpus = [
      { repo: 'org/a', sha: SHA_A, ecosystem: 'python', evidenceCategory: 'dependency-consumer' },
    ];
    const ev = {
      name: 'Flask',
      source: 'pyproject.toml',
      evidenceType: 'dependency',
      dependencyRole: 'runtime',
      category: 'dependency-consumer',
    };
    const gap = { ...ev, reason: 'Deferred' };

    expect(() =>
      validateP32EvaluationContracts(corpus, { 'org/a': [ev, ev] }, {}),
    ).toThrow(/Duplicate expected evidence tuple/);

    expect(() =>
      validateP32EvaluationContracts(corpus, { 'org/a': [] }, { 'org/a': [gap, gap] }),
    ).toThrow(/Duplicate known-gap evidence tuple/);

    expect(() =>
      validateP32EvaluationContracts(corpus, { 'org/a': [ev] }, { 'org/a': [gap] }),
    ).toThrow(/both implemented and known-gap/);
  });

  it('tracks unique supporting repositories across primary, secondary, expected, and gap categories without double-counting', () => {
    const corpus = [
      {
        repo: 'nestjs/nest',
        sha: SHA_A,
        ecosystem: 'js-ts',
        evidenceCategory: 'package-self-identity',
        secondaryEvidenceCategories: ['dependency-consumer', 'package-self-identity'],
      },
      {
        repo: 'tokio-rs/axum',
        sha: SHA_B,
        ecosystem: 'rust',
        evidenceCategory: 'workspace-declaration',
        secondaryEvidenceCategories: ['package-self-identity'],
      },
    ];
    const expectedMap = {
      'nestjs/nest': [
        { name: 'NestJS', source: 'package.json', evidenceType: 'package-identity', category: 'package-self-identity' },
        { name: 'Express', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
      ],
      'tokio-rs/axum': [],
    };
    const gapMap = {
      'tokio-rs/axum': [
        { name: 'Axum', source: 'Cargo.toml', evidenceType: 'workspace-dependency', category: 'workspace-declaration', reason: 'Deferred' },
        { name: 'Axum', source: 'axum/Cargo.toml', evidenceType: 'package-identity', category: 'package-self-identity', reason: 'Deferred' },
      ],
    };
    const observed = new Map([
      ['nestjs/nest', { ok: true, complete: true, entriesScanned: 100, detectedFrameworks: expectedMap['nestjs/nest'] }],
      ['tokio-rs/axum', { ok: true, complete: true, entriesScanned: 50, detectedFrameworks: [] }],
    ]);

    const res = evaluateP32Results(corpus, observed, expectedMap, gapMap);
    expect(res.summary.evidenceRegressionStatus).toBe('PASS');
    expect(res.summary.detectionCoverageStatus).toBe(COVERAGE_STATUSES.PARTIALLY_IMPLEMENTED);

    // nestjs/nest counts once in package-self-identity (primary) AND once in dependency-consumer (secondary + evidence).
    // tokio-rs/axum counts once in workspace-declaration (primary) AND once in package-self-identity (secondary + gap).
    expect(res.metricsByCategory['package-self-identity'].primaryCategoryRepos).toBe(1);
    expect(res.metricsByCategory['package-self-identity'].supportingRepoCount).toBe(2);
    expect(res.metricsByCategory['package-self-identity'].supportingRepos).toEqual(['nestjs/nest', 'tokio-rs/axum']);
    expect(res.metricsByCategory['dependency-consumer'].primaryCategoryRepos).toBe(0);
    expect(res.metricsByCategory['dependency-consumer'].supportingRepoCount).toBe(1);
    expect(res.metricsByCategory['dependency-consumer'].supportingRepos).toEqual(['nestjs/nest']);
    expect(res.metricsByCategory['workspace-declaration'].primaryCategoryRepos).toBe(1);
    expect(res.metricsByCategory['workspace-declaration'].supportingRepoCount).toBe(1);
  });

  it('enforces strict matching for group, role, and source path (including Litestar)', () => {
    const expected = [
      { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'package-identity', category: 'package-self-identity' },
      { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'dev', category: 'dependency-consumer' },
    ];
    expect(scoreEvidenceSets(expected, expected).exact).toBe(true);
    expect(scoreEvidenceSets(expected, [expected[0], { ...expected[1], dependencyGroup: 'docs' }]).exact).toBe(false);
    expect(scoreEvidenceSets(expected, [expected[0], { ...expected[1], dependencyRole: 'runtime' }]).exact).toBe(false);
    expect(scoreEvidenceSets(expected, [expected[0], { ...expected[1], source: 'requirements.txt' }]).exact).toBe(false);
  });

  it('keeps P30 stable-field compatibility unchanged and transparently reports skipped frameworks', () => {
    const scope = resolveEvaluatedFields(['primaryLanguage', 'packageManagers', 'manifests', 'lockfiles']);
    expect(scope.skippedFields).toEqual(['frameworks']);

    const entries = [
      {
        repo: 'fastapi/fastapi',
        sha: SHA_A,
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
          report: { truncated: false, entries: [], source: { complete: true, limitations: [], resolvedCommitSha: SHA_A } },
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

    const res = evaluateBenchmarkRows(entries, actualByRepo, { fields: scope.evaluatedFields });
    expect(res.passed).toBe(true);
    expect(res.summary.frameworks).toBeUndefined();
    const md = renderMarkdownReport({ benchmarkVersion: '1.3.0', repositories: entries, securityRegressionCases: [] }, res);
    expect(md).toContain('Skipped fields (NOT evaluated or reported as passing)');
  });

  it('fails regression on negative-control false positives and incomplete scans and records schema 3.1.0', () => {
    const corpus = [
      { repo: 'org/clean', sha: SHA_A, ecosystem: 'js-ts', evidenceCategory: 'negative-control' },
      { repo: 'org/partial', sha: SHA_B, ecosystem: 'js-ts', evidenceCategory: 'dependency-consumer' },
    ];
    const expectedMap = {
      'org/clean': [],
      'org/partial': [
        { name: 'React', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
      ],
    };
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
      ['org/partial', { ok: true, complete: false, limitations: ['max_tree_entries'], detectedFrameworks: [] }],
    ]);

    const res = evaluateP32Results(corpus, observed, expectedMap, {});
    expect(res.summary.evidenceRegressionStatus).toBe('FAIL');
    expect(res.summary.incompleteScans).toBe(1);
    expect(res.metricsByCategory['negative-control'].falsePositives).toBe(1);
    expect(res.metricsByCategory['dependency-consumer'].detected).toBe(0);

    const prov = collectP32Provenance(
      { corpusVersion: '1.1.0' },
      { scannerImplementationRevision: SHA_A, evaluationRunnerRevision: SHA_B, repositoryHeadRevision: SHA_C },
    );
    expect(prov.resultsVersion).toBe('3.1.0');
  });
});
