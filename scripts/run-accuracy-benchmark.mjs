import fs from 'node:fs/promises';
import path from 'node:path';
import { scanGitHubRepository } from '../dist/github/scanner.js';

const BENCHMARK_PATH = path.resolve('benchmarks/p30-gold-benchmark.json');

function scoreSets(expected, actual) {
  const exp = new Set(expected);
  const act = new Set(actual);
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const item of act) {
    if (exp.has(item)) tp += 1;
    else fp += 1;
  }
  for (const item of exp) {
    if (!act.has(item)) fn += 1;
  }
  return { tp, fp, fn, exact: fp === 0 && fn === 0 };
}

function summarize(counts) {
  const { tp, fp, fn, exact, total } = counts;
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    tp,
    fp,
    fn,
    precision: Number((precision * 100).toFixed(1)),
    recall: Number((recall * 100).toFixed(1)),
    f1: Number((f1 * 100).toFixed(1)),
    exactMatchRate: Number(((exact / total) * 100).toFixed(1)),
  };
}

const raw = JSON.parse(await fs.readFile(BENCHMARK_PATH, 'utf8'));
const token = process.env.GITHUB_TOKEN;

const fields = ['primaryLanguage', 'packageManagers', 'manifests', 'lockfiles', 'frameworks'];
const totals = Object.fromEntries(
  fields.map((f) => [f, { tp: 0, fp: 0, fn: 0, exact: 0, total: 0 }]),
);

const results = [];
for (const entry of raw.repositories) {
  try {
    const report = await scanGitHubRepository(`https://github.com/${entry.repo}`, {
      ref: entry.sha,
      ...(token ? { token } : {}),
    });
    const actual = {
      primaryLanguage: report.metadata.languages?.primaryLanguage
        ? [report.metadata.languages.primaryLanguage]
        : [],
      packageManagers: report.metadata.dependencies?.packageManagers ?? [],
      manifests: report.metadata.dependencies?.manifests ?? [],
      lockfiles: report.metadata.dependencies?.lockfiles ?? [],
      frameworks: (report.metadata.languages?.frameworks ?? []).map((f) => f.name),
    };
    const row = { repo: entry.repo, sha: entry.sha, ok: true, diffs: {} };
    for (const field of fields) {
      const expList = Array.isArray(entry.expected[field])
        ? entry.expected[field]
        : entry.expected[field]
          ? [entry.expected[field]]
          : [];
      const s = scoreSets(expList, actual[field]);
      totals[field].tp += s.tp;
      totals[field].fp += s.fp;
      totals[field].fn += s.fn;
      totals[field].exact += s.exact ? 1 : 0;
      totals[field].total += 1;
      if (!s.exact) {
        row.diffs[field] = { expected: expList, actual: actual[field] };
      }
    }
    results.push(row);
    console.log(JSON.stringify(row));
  } catch (err) {
    const row = { repo: entry.repo, sha: entry.sha, ok: false, error: err instanceof Error ? err.message : String(err) };
    results.push(row);
    console.log(JSON.stringify(row));
  }
}

const summary = Object.fromEntries(fields.map((f) => [f, summarize(totals[f])]));
console.log('=== SUMMARY ===');
console.log(JSON.stringify({ totalRepos: raw.repositories.length, scannedOk: results.filter((r) => r.ok).length, summary }, null, 2));
