import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertNoHoldoutOverlap,
  computeEcosystemBreakdown,
  evaluateP33Holdout,
  renderP33MarkdownReport,
  collectP33Provenance,
} from '../../scripts/run-p33-holdout-evaluation.mjs';
import { validateP32EvaluationContracts } from '../../scripts/run-p32-1-framework-evaluation.mjs';

const SHA_1 = '1'.repeat(40);
const SHA_2 = '2'.repeat(40);

describe('P33 — Independent Holdout Accuracy & Reliability Evaluation', () => {
  it('validates the committed 35-repo holdout corpus has zero overlap with P30 and P32 and balanced ecosystems', async () => {
    const corpus = JSON.parse(await fs.readFile(path.resolve('benchmarks/p33-holdout-corpus.json'), 'utf8'));
    const expected = JSON.parse(await fs.readFile(path.resolve('benchmarks/p33-holdout-expected-evidence.json'), 'utf8'));
    const knownGaps = JSON.parse(await fs.readFile(path.resolve('benchmarks/p33-holdout-known-gaps.json'), 'utf8'));
    const p30 = JSON.parse(await fs.readFile(path.resolve('benchmarks/p30-gold-benchmark.json'), 'utf8'));
    const p32 = JSON.parse(await fs.readFile(path.resolve('benchmarks/p32-detection-coverage-corpus.json'), 'utf8'));

    expect(corpus.repositories).toHaveLength(35);
    expect(assertNoHoldoutOverlap(corpus.repositories, p30.repositories, p32.repositories)).toBe(true);
    expect(validateP32EvaluationContracts(corpus.repositories, expected, knownGaps)).toBe(true);

    const ecoCounts = new Map<string, number>();
    for (const r of corpus.repositories) {
      ecoCounts.set(r.ecosystem, (ecoCounts.get(r.ecosystem) ?? 0) + 1);
    }
    for (const eco of ['js-ts', 'python', 'go', 'rust', 'java', 'php', 'ruby']) {
      expect(ecoCounts.get(eco)).toBe(5);
    }
  });

  it('rejects holdout overlap with P30 or P32 repositories', () => {
    expect(() =>
      assertNoHoldoutOverlap(
        [{ repo: 'pallets/flask', sha: SHA_1, ecosystem: 'python', evidenceCategory: 'negative-control' }],
        [{ repo: 'pallets/flask' }],
        [],
      ),
    ).toThrow(/Holdout overlap violation/);
  });

  it('rejects missing expected entries, unexpected keys, invalid SHAs, duplicates, and gap overlap', () => {
    const repo = { repo: 'org/sample', sha: SHA_1, ecosystem: 'go', evidenceCategory: 'negative-control' };
    expect(() => validateP32EvaluationContracts([repo], {}, {})).toThrow(/Missing explicit/);
    expect(() => validateP32EvaluationContracts([repo], { 'org/sample': [], 'org/extra': [] }, {})).toThrow(/Unexpected/);
    expect(() => validateP32EvaluationContracts([{ ...repo, sha: 'main' }], { 'org/sample': [] }, {})).toThrow(/Invalid pinned commit SHA/);
    expect(() =>
      validateP32EvaluationContracts(
        [repo, { ...repo, repo: 'ORG/SAMPLE', sha: SHA_2 }],
        { 'org/sample': [], 'ORG/SAMPLE': [] },
        {},
      ),
    ).toThrow(/Duplicate corpus repository/);

    const ev = { name: 'Gin', source: 'go.mod', evidenceType: 'dependency', dependencyRole: 'unclassified', category: 'dependency-consumer' };
    expect(() =>
      validateP32EvaluationContracts([repo], { 'org/sample': [ev] }, { 'org/sample': [{ ...ev, reason: 'gap' }] }),
    ).toThrow(/both implemented and known-gap/);
  });

  it('computes per-ecosystem aggregation, detects role/source/group mismatches, false positives, and incomplete/error scans', () => {
    const corpus = [
      { repo: 'org/ok', sha: SHA_1, ecosystem: 'php', evidenceCategory: 'dependency-consumer' },
      { repo: 'org/clean', sha: SHA_2, ecosystem: 'go', evidenceCategory: 'negative-control' },
    ];
    const expected = {
      'org/ok': [{ name: 'Symfony', source: 'composer.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' }],
      'org/clean': [],
    };
    const observed = new Map([
      ['org/ok', { ok: true, complete: true, entriesScanned: 10, detectedFrameworks: [{ name: 'Symfony', source: 'composer.json', evidenceType: 'dependency', dependencyRole: 'dev' }] }],
      ['org/clean', { ok: true, complete: false, limitations: ['max_tree_entries'], detectedFrameworks: [] }],
    ]);

    const res = evaluateP33Holdout(corpus, observed, expected, {});
    expect(res.summary.evidenceRegressionStatus).toBe('FAIL');
    expect(res.summary.evidenceMismatches).toBe(1);
    expect(res.summary.incompleteScans).toBe(1);
    expect(res.byEcosystem.php.mismatchRepos).toBe(1);
    expect(res.byEcosystem.go.incompleteScans).toBe(1);

    const prov = collectP33Provenance(
      { corpusVersion: '1.0.0' },
      { scannerImplementationRevision: SHA_1, evaluationRunnerRevision: SHA_2, repositoryHeadRevision: SHA_2, runTimestamp: '2027-01-01T00:00:00.000Z' },
    );
    const md = renderP33MarkdownReport({ provenance: prov, ...res });
    expect(md).toContain('P33 — Independent Holdout Accuracy & Reliability Results');
    expect(md).toContain('FAIL');

    const eb = computeEcosystemBreakdown([
      { ecosystem: 'ruby', status: 'SCAN_ERROR' },
    ]);
    expect(eb.ruby.scanErrors).toBe(1);
  });
});
