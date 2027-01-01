import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  evaluateBenchmarkRows,
  renderMarkdownReport,
  resolveEvaluatedFields,
  validateBenchmarkDefinition,
} from '../../scripts/run-accuracy-benchmark.mjs';

const MAVEN_REPOS = new Set([
  'google/gson',
  'apache/commons-lang',
  'spring-projects/spring-petclinic',
]);

describe('P32.2.1 — Benchmark Lane Separation', () => {
  it('P30 legacy lane skips packageManagers and frameworks transparently without reporting them as passing', () => {
    const scope = resolveEvaluatedFields(['primaryLanguage', 'manifests', 'lockfiles']);
    expect(scope.evaluatedFields).toEqual(['primaryLanguage', 'manifests', 'lockfiles']);
    expect(scope.skippedFields).toEqual(['packageManagers', 'frameworks']);

    const sha = 'a'.repeat(40);
    const entries = [
      {
        repo: 'google/gson',
        sha,
        expected: {
          primaryLanguage: 'Java',
          packageManagers: [],
          manifests: ['pom.xml'],
          lockfiles: [],
          frameworks: [],
        },
      },
    ];
    const actualByRepo = new Map([
      [
        'google/gson',
        {
          ok: true,
          report: { truncated: false, entries: [], source: { complete: true, limitations: [], resolvedCommitSha: sha } },
          actual: {
            primaryLanguage: ['Java'],
            packageManagers: ['Maven'],
            manifests: ['pom.xml'],
            lockfiles: [],
            frameworks: [],
          },
        },
      ],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo, { fields: scope.evaluatedFields });
    expect(res.passed).toBe(true);
    expect(res.skippedFields).toEqual(['packageManagers', 'frameworks']);
    expect(res.summary.packageManagers).toBeUndefined();
    expect(res.summary.frameworks).toBeUndefined();

    const md = renderMarkdownReport({ benchmarkVersion: '1.3.0', repositories: entries }, res);
    expect(md).toContain('Skipped fields (NOT evaluated or reported as passing)');
    expect(md).toContain('packageManagers, frameworks');
  });

  it('validates P32.2 package-manager benchmark preserves 25 repos, updates only the 3 Maven repos, and leaves P30 intact', async () => {
    const p30 = JSON.parse(await fs.readFile(path.resolve('benchmarks/p30-gold-benchmark.json'), 'utf8'));
    const p32_2 = JSON.parse(
      await fs.readFile(path.resolve('benchmarks/p32-2-package-manager-benchmark.json'), 'utf8'),
    );

    expect(validateBenchmarkDefinition(p30)).toBe(true);
    expect(validateBenchmarkDefinition(p32_2)).toBe(true);
    expect(p30.benchmarkVersion).toBe('1.3.0');
    expect(p32_2.benchmarkVersion).toBe('2.0.0');
    expect(p32_2.repositories).toHaveLength(25);

    const p30ByRepo = new Map(p30.repositories.map((r: { repo: string }) => [r.repo, r]));
    for (const entry of p32_2.repositories) {
      const orig = p30ByRepo.get(entry.repo);
      expect(entry.sha).toBe(orig.sha);
      if (MAVEN_REPOS.has(entry.repo)) {
        expect(orig.expected.packageManagers).toEqual([]);
        expect(entry.expected.packageManagers).toEqual(['Maven']);
        const pmEv = entry.evidence.find((e: { field: string }) => e.field === 'packageManagers');
        expect(pmEv?.type).toBe('manifest-declaration');
        expect(pmEv?.path).toBe('pom.xml');
      } else {
        expect(entry.expected.packageManagers).toEqual(orig.expected.packageManagers);
      }
    }
  });

  it('accepts verified Maven, rejects unexpected extra package manager, incomplete scan, and SHA mismatch', () => {
    const sha = 'b'.repeat(40);
    const entry = {
      repo: 'google/gson',
      sha,
      expected: { primaryLanguage: 'Java', packageManagers: ['Maven'], manifests: ['pom.xml'], lockfiles: [], frameworks: [] },
    };
    const mkReport = (overrides: Record<string, unknown> = {}) => ({
      truncated: false,
      entries: [],
      source: { complete: true, limitations: [], resolvedCommitSha: sha },
      ...overrides,
    });

    // Exact Maven match -> PASS
    const okRes = evaluateBenchmarkRows(
      [entry],
      new Map([['google/gson', { ok: true, report: mkReport(), actual: { packageManagers: ['Maven'] } }]]),
      { fields: ['packageManagers'] },
    );
    expect(okRes.passed).toBe(true);

    // Unexpected extra package manager -> FAIL
    const extraRes = evaluateBenchmarkRows(
      [entry],
      new Map([['google/gson', { ok: true, report: mkReport(), actual: { packageManagers: ['Maven', 'Gradle'] } }]]),
      { fields: ['packageManagers'] },
    );
    expect(extraRes.passed).toBe(false);
    expect(extraRes.mismatchCount).toBe(1);

    // Incomplete scan -> FAIL
    const incRes = evaluateBenchmarkRows(
      [entry],
      new Map([['google/gson', { ok: true, report: mkReport({ truncated: true }), actual: { packageManagers: ['Maven'] } }]]),
      { fields: ['packageManagers'] },
    );
    expect(incRes.passed).toBe(false);
    expect(incRes.incompleteScanCount).toBe(1);

    // SHA mismatch -> FAIL
    const shaRes = evaluateBenchmarkRows(
      [entry],
      new Map([['google/gson', { ok: true, report: mkReport({ source: { complete: true, limitations: [], resolvedCommitSha: 'c'.repeat(40) } }), actual: { packageManagers: ['Maven'] } }]]),
      { fields: ['packageManagers'] },
    );
    expect(shaRes.passed).toBe(false);
    expect(shaRes.incompleteScanCount).toBe(1);
  });
});
