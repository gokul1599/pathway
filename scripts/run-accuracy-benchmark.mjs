import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const BENCHMARK_FIELDS = [
  'primaryLanguage',
  'packageManagers',
  'manifests',
  'lockfiles',
  'frameworks',
];

const SHA_PATTERN = /^[0-9a-f]{40}$/i;

export function validateBenchmarkDefinition(def) {
  if (!def || typeof def !== 'object' || !Array.isArray(def.repositories)) {
    throw new Error('Benchmark definition must contain a repositories array.');
  }
  const seen = new Set();
  for (const entry of def.repositories) {
    if (!entry || typeof entry.repo !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(entry.repo)) {
      throw new Error(`Invalid repository slug: ${JSON.stringify(entry?.repo)}`);
    }
    const key = entry.repo.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate benchmark repository entry: ${entry.repo}`);
    }
    seen.add(key);
    if (typeof entry.sha !== 'string' || !SHA_PATTERN.test(entry.sha)) {
      throw new Error(`Invalid commit SHA for ${entry.repo}: ${JSON.stringify(entry.sha)}`);
    }
    if (!entry.expected || typeof entry.expected !== 'object') {
      throw new Error(`Missing expected object for ${entry.repo}`);
    }
  }
  return true;
}

export function scoreSets(expected, actual) {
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

export function summarizeCounts({ tp, fp, fn, exact, total }) {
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
    exactMatchRate: total > 0 ? Number(((exact / total) * 100).toFixed(1)) : 0,
  };
}

export function evaluateBenchmarkRows(entries, actualByRepo) {
  const totals = Object.fromEntries(
    BENCHMARK_FIELDS.map((f) => [f, { tp: 0, fp: 0, fn: 0, exact: 0, total: 0 }]),
  );
  const rows = [];
  let scanFailures = 0;
  let mismatchCount = 0;

  for (const entry of entries) {
    const actualResult = actualByRepo.get(entry.repo);
    if (!actualResult || !actualResult.ok) {
      scanFailures += 1;
      rows.push({
        repo: entry.repo,
        sha: entry.sha,
        ok: false,
        error: actualResult?.error ?? 'No scan result returned',
        diffs: {},
      });
      continue;
    }

    const diffs = {};
    for (const field of BENCHMARK_FIELDS) {
      const expList = Array.isArray(entry.expected[field])
        ? entry.expected[field]
        : entry.expected[field]
          ? [entry.expected[field]]
          : [];
      const actList = Array.isArray(actualResult.actual[field])
        ? actualResult.actual[field]
        : actualResult.actual[field]
          ? [actualResult.actual[field]]
          : [];
      const s = scoreSets(expList, actList);
      totals[field].tp += s.tp;
      totals[field].fp += s.fp;
      totals[field].fn += s.fn;
      totals[field].exact += s.exact ? 1 : 0;
      totals[field].total += 1;
      if (!s.exact) {
        diffs[field] = { expected: [...new Set(expList)].sort(), actual: [...new Set(actList)].sort() };
        mismatchCount += 1;
      }
    }

    rows.push({ repo: entry.repo, sha: entry.sha, ok: true, diffs });
  }

  const summary = Object.fromEntries(
    BENCHMARK_FIELDS.map((f) => [f, summarizeCounts(totals[f])]),
  );
  const scannedOk = entries.length - scanFailures;
  return {
    totalRepos: entries.length,
    scannedOk,
    scanFailures,
    scanCoveragePct: entries.length > 0 ? Number(((scannedOk / entries.length) * 100).toFixed(1)) : 0,
    mismatchCount,
    passed: scanFailures === 0 && mismatchCount === 0,
    summary,
    rows,
  };
}

export function renderMarkdownReport(def, result) {
  const lines = [
    `# P30.1 Gold-Standard Benchmark Report (v${def.benchmarkVersion})`,
    '',
    `- **Total accuracy repositories:** \`${result.totalRepos}\``,
    `- **Scanned successfully:** \`${result.scannedOk}/${result.totalRepos}\` (\`${result.scanCoveragePct}%\` coverage)`,
    `- **Scan failures:** \`${result.scanFailures}\``,
    `- **Detection mismatches:** \`${result.mismatchCount}\``,
    `- **Gate status:** **${result.passed ? 'PASS' : 'FAIL'}**`,
    '',
    '> Manually curated sample — not statistically representative of all GitHub repositories.',
    '',
    '## Metrics by Field',
    '',
    '| Field | TP | FP | FN | Precision | Recall | F1 | Exact-Match |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const field of BENCHMARK_FIELDS) {
    const s = result.summary[field];
    lines.push(`| \`${field}\` | ${s.tp} | ${s.fp} | ${s.fn} | ${s.precision}% | ${s.recall}% | ${s.f1}% | ${s.exactMatchRate}% |`);
  }
  lines.push('', '## Repository Results', '', '| Repository | Pinned SHA | Status | Mismatches |', '| --- | --- | --- | --- |');
  for (const row of result.rows) {
    const status = row.ok ? (Object.keys(row.diffs).length === 0 ? 'PASS' : 'MISMATCH') : 'SCAN_FAIL';
    const detail = row.ok
      ? (Object.keys(row.diffs).length === 0 ? 'None' : Object.keys(row.diffs).join(', '))
      : row.error;
    lines.push(`| \`${row.repo}\` | \`${row.sha.slice(0, 7)}\` | ${status} | ${detail} |`);
  }
  if (Array.isArray(def.securityRegressionCases) && def.securityRegressionCases.length > 0) {
    lines.push('', '## Security Regression Cases (Excluded from Accuracy Counts)', '');
    for (const sc of def.securityRegressionCases) {
      lines.push(`- \`${sc.repo}\` (\`${sc.sha.slice(0, 7)}\`) — expected \`${sc.expectedOutcome}\` via ${sc.expectedGuard}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const benchmarkPath = path.resolve(getArg('--benchmark') ?? 'benchmarks/p30-gold-benchmark.json');
  const jsonOut = getArg('--json-out');
  const mdOut = getArg('--md-out');

  const { scanGitHubRepository } = await import('../dist/github/scanner.js');
  const def = JSON.parse(await fs.readFile(benchmarkPath, 'utf8'));
  validateBenchmarkDefinition(def);

  const token = process.env.GITHUB_TOKEN;
  const actualByRepo = new Map();

  for (const entry of def.repositories) {
    try {
      const report = await scanGitHubRepository(`https://github.com/${entry.repo}`, {
        ref: entry.sha,
        ...(token ? { token } : {}),
      });
      actualByRepo.set(entry.repo, {
        ok: true,
        actual: {
          primaryLanguage: report.metadata.languages?.primaryLanguage
            ? [report.metadata.languages.primaryLanguage]
            : [],
          packageManagers: report.metadata.dependencies?.packageManagers ?? [],
          manifests: report.metadata.dependencies?.manifests ?? [],
          lockfiles: report.metadata.dependencies?.lockfiles ?? [],
          frameworks: (report.metadata.languages?.frameworks ?? []).map((f) => f.name),
        },
      });
    } catch (err) {
      actualByRepo.set(entry.repo, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const result = evaluateBenchmarkRows(def.repositories, actualByRepo);
  const payload = {
    benchmarkVersion: def.benchmarkVersion,
    generatedAt: new Date().toISOString(),
    ...result,
    securityRegressionCases: def.securityRegressionCases ?? [],
  };

  if (jsonOut) {
    await fs.mkdir(path.dirname(path.resolve(jsonOut)), { recursive: true });
    await fs.writeFile(path.resolve(jsonOut), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }
  if (mdOut) {
    await fs.mkdir(path.dirname(path.resolve(mdOut)), { recursive: true });
    await fs.writeFile(path.resolve(mdOut), renderMarkdownReport(def, result), 'utf8');
  }

  console.log(JSON.stringify({
    totalRepos: result.totalRepos,
    scannedOk: result.scannedOk,
    scanCoveragePct: result.scanCoveragePct,
    scanFailures: result.scanFailures,
    mismatchCount: result.mismatchCount,
    passed: result.passed,
    summary: result.summary,
  }, null, 2));

  if (!result.passed) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
