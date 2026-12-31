import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  evaluateBenchmarkRows,
  renderMarkdownReport,
  scoreSets,
  summarizeCounts,
  validateBenchmarkDefinition,
} from '../../scripts/run-accuracy-benchmark.mjs';

const BENCHMARK_PATH = path.resolve('benchmarks/p30-gold-benchmark.json');

describe('P30.1 — Benchmark Integrity & Quality Gates', () => {
  it('validates the committed 25-repository gold benchmark and security separation', async () => {
    const def = JSON.parse(await fs.readFile(BENCHMARK_PATH, 'utf8'));
    expect(validateBenchmarkDefinition(def)).toBe(true);
    expect(def.repositories).toHaveLength(25);
    expect(def.securityRegressionCases).toHaveLength(2);

    const byRepo = new Map(def.repositories.map((r: { repo: string }) => [r.repo, r]));
    expect(byRepo.get('fastapi/fastapi').expected.frameworks).toEqual(['FastAPI']);
    expect(byRepo.get('encode/httpx').expected.manifests).toEqual(['pyproject.toml', 'requirements.txt']);
    expect(byRepo.get('spring-projects/spring-petclinic').expected.manifests).toEqual(['build.gradle', 'pom.xml']);
    expect(byRepo.get('clap-rs/clap').expected.lockfiles).toEqual(['Cargo.lock']);
    expect(byRepo.get('go-chi/chi').expected.lockfiles).toEqual([]);
    expect(byRepo.get('gorilla/mux').expected.lockfiles).toEqual([]);
    expect(byRepo.has('vercel/next.js')).toBe(false);
    expect(byRepo.has('junit-team/junit5')).toBe(false);
  });

  it('rejects invalid SHAs, duplicate repos, and missing expected objects', () => {
    expect(() =>
      validateBenchmarkDefinition({
        repositories: [{ repo: 'a/b', sha: 'main', expected: {} }],
      }),
    ).toThrow(/Invalid commit SHA/);

    expect(() =>
      validateBenchmarkDefinition({
        repositories: [
          { repo: 'a/b', sha: '0'.repeat(40), expected: {} },
          { repo: 'A/B', sha: '1'.repeat(40), expected: {} },
        ],
      }),
    ).toThrow(/Duplicate benchmark/);

    expect(() =>
      validateBenchmarkDefinition({
        repositories: [{ repo: 'a/b', sha: '0'.repeat(40) }],
      }),
    ).toThrow(/Missing expected/);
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

  it('fails the benchmark gate on scan failures or deliberate detection mismatches', () => {
    const entries = [
      {
        repo: 'org/repo-a',
        sha: 'a'.repeat(40),
        expected: { primaryLanguage: 'Python', packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: [] },
      },
      {
        repo: 'org/repo-b',
        sha: 'b'.repeat(40),
        expected: { primaryLanguage: 'Rust', packageManagers: ['Cargo'], manifests: ['Cargo.toml'], lockfiles: [], frameworks: [] },
      },
    ];
    const actualByRepo = new Map([
      ['org/repo-a', { ok: true, actual: { primaryLanguage: ['JavaScript'], packageManagers: ['uv'], manifests: ['pyproject.toml'], lockfiles: ['uv.lock'], frameworks: [] } }],
      ['org/repo-b', { ok: false, error: 'timeout' }],
    ]);

    const res = evaluateBenchmarkRows(entries, actualByRepo);
    expect(res.passed).toBe(false);
    expect(res.scanFailures).toBe(1);
    expect(res.mismatchCount).toBe(1);
    expect(res.scanCoveragePct).toBe(50);

    const md = renderMarkdownReport({ benchmarkVersion: '1.1.0', repositories: entries, securityRegressionCases: [] }, res);
    expect(md).toContain('**FAIL**');
    expect(md).toContain('SCAN_FAIL');
    expect(md).toContain('MISMATCH');
  });
});
